with rounds as (
    select
        date_trunc('month', call_date)::date as call_month,
        sum(unflagged_call_count)::bigint as unflagged_call_count,
        sum(flagged_call_count)::bigint as flagged_call_count,
        sum(unreviewable_call_count)::bigint as unreviewable_call_count,
        max(call_date)
        = (date_trunc('month', max(call_date)) + interval '1 month - 1 day')::date as is_month_sampled,
        count(distinct random_rate) = 1 as has_one_rate
    from {{ ref('stg_review_rounds') }}
    group by 1
),

calls as (
    -- Two reviewers can disagree. Each choice below makes ESO look worse, never better: one
    -- violation is enough for a missed call, but a flagged call needs every reviewer to agree.
    select
        date_trunc('month', call_date)::date as call_month,
        queue = 'RANDOM' as is_random,
        score >= {{ var('risk_threshold_medium') }} as is_flagged,
        bool_or(verdict is null) as is_pending,
        bool_or(verdict is not null) as is_reviewed,
        coalesce(bool_or(verdict = 'VIOLATION'), false) as has_violation,
        coalesce(bool_or(verdict = 'UNSURE'), false) as has_unsure,
        coalesce(bool_and(verdict = 'VIOLATION'), false) as is_confirmed,
        coalesce(bool_or(source = 'RECORDING'), false) as has_recording,
        max(verdict) filter (where slot = 1) as first_verdict,
        max(verdict) filter (where slot = 2) as second_verdict
    from {{ ref('stg_review_assignments') }}
    group by call_id, call_date, queue, score
),

reviewed as (
    select
        call_month,
        count(*) filter (where is_random) as random_call_count,
        count(*) filter (where is_random and is_reviewed) as random_reviewed_call_count,
        count(*) filter (where is_random and has_recording) as random_recording_call_count,
        count(*) filter (where is_random and has_violation) as random_violation_call_count,
        count(*) filter (where is_random and has_unsure and not has_violation)
            as random_unsure_call_count,
        count(*) filter (where is_random and is_pending) as random_pending_call_count,
        count(*) filter (where is_flagged and is_confirmed) as confirmed_flagged_call_count
    from calls
    group by 1
),

pairs as (
    select
        call_month,
        count(*) as double_reviewed_call_count,
        avg((first_verdict = second_verdict)::int) as observed_agreement,
        -- Agreement expected by chance: for each verdict, share of reviewer 1 x share of reviewer 2
        avg((first_verdict = 'VIOLATION')::int) * avg((second_verdict = 'VIOLATION')::int)
        + avg((first_verdict = 'CLEAN')::int) * avg((second_verdict = 'CLEAN')::int)
        + avg((first_verdict = 'UNSURE')::int) * avg((second_verdict = 'UNSURE')::int)
            as chance_agreement
    from calls
    where first_verdict is not null and second_verdict is not null
    group by 1
),

joined as (
    select
        rounds.*,
        coalesce(reviewed.random_call_count, 0) as random_call_count,
        coalesce(reviewed.random_reviewed_call_count, 0) as random_reviewed_call_count,
        coalesce(reviewed.random_recording_call_count, 0) as random_recording_call_count,
        coalesce(reviewed.random_violation_call_count, 0) as random_violation_call_count,
        coalesce(reviewed.random_unsure_call_count, 0) as random_unsure_call_count,
        coalesce(reviewed.confirmed_flagged_call_count, 0) as confirmed_flagged_call_count,
        coalesce(pairs.double_reviewed_call_count, 0) as double_reviewed_call_count,
        (pairs.observed_agreement - pairs.chance_agreement)
        / nullif(1 - pairs.chance_agreement, 0) as kappa,
        rounds.is_month_sampled and rounds.has_one_rate
        and coalesce(reviewed.random_reviewed_call_count, 0) > 0
        and reviewed.random_pending_call_count = 0 as is_final
    from rounds
    left join reviewed on rounds.call_month = reviewed.call_month
    left join pairs on rounds.call_month = pairs.call_month
),

bounded as (
    select
        *,
        case when is_final then
            public.binomial_upper_bound(
                random_violation_call_count + random_unsure_call_count, random_reviewed_call_count
            )
        end as rate_upper
    from joined
),

estimated as (
    select
        *,
        floor(rate_upper * unflagged_call_count)::bigint as missed_upper
    from bounded
)

select
    call_month,
    unflagged_call_count,
    flagged_call_count,
    unreviewable_call_count,
    random_call_count,
    random_reviewed_call_count,
    random_recording_call_count,
    random_violation_call_count,
    random_unsure_call_count,
    confirmed_flagged_call_count,
    is_final,
    case when is_final then
        round(random_violation_call_count::numeric / random_reviewed_call_count, 4)
    end as unflagged_violation_rate,
    round(rate_upper::numeric, 4) as unflagged_violation_rate_upper_95,
    missed_upper as missed_violation_call_count_upper_95,
    round(missed_upper::numeric / nullif(missed_upper + confirmed_flagged_call_count, 0), 4)
        as missed_violation_share_upper_95,
    double_reviewed_call_count,
    round(kappa, 4) as reviewer_kappa
from estimated
