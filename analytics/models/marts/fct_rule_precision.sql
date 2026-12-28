with fired as (
    -- A rule can match several times in one call; flags are per call, so count calls.
    select
        events.rule_id,
        events.call_id,
        date_trunc('month', calls.call_date)::date as call_month,
        max(events.category) as category,
        count(*) as event_count
    from {{ ref('stg_risk_events') }} as events
    inner join {{ ref('stg_calls') }} as calls on events.call_id = calls.call_id
    group by 1, 2, 3
),

classified as (
    select
        fired.*,
        exists (
            select 1
            from {{ ref('stg_false_positive_flags') }} as flags
            where flags.call_id = fired.call_id
                and fired.rule_id = any(flags.rule_ids)
        ) as is_flagged,
        exists (
            select 1
            from {{ ref('stg_false_positive_flags') }} as flags
            where flags.call_id = fired.call_id
                and cardinality(flags.rule_ids) = 0
        ) as has_unattributed_flag
    from fired
),

counted as (
    select
        rule_id,
        call_month,
        max(category) as category,
        sum(event_count)::bigint as event_count,
        count(*) as fired_call_count,
        count(*) filter (where is_flagged) as flagged_call_count,
        count(*) filter (where has_unattributed_flag and not is_flagged)
            as unattributed_flagged_call_count
    from classified
    group by 1, 2
)

select
    *,
    round(1 - flagged_call_count::numeric / fired_call_count, 4) as estimated_precision,
    round(
        1 - (flagged_call_count + unattributed_flagged_call_count)::numeric / fired_call_count, 4
    ) as estimated_precision_conservative
from counted
