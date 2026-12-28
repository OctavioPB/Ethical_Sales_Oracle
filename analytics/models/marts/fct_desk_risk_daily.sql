with calls as (
    select
        calls.call_date,
        calls.region,
        calls.desk_id,
        scores.score
    from {{ ref('stg_calls') }} as calls
    left join {{ ref('stg_call_risk_scores') }} as scores on calls.call_id = scores.call_id
)

select
    call_date,
    region,
    desk_id,
    count(*) as call_count,
    count(score) as scored_call_count,
    round(avg(score), 2) as avg_score,
    max(score) as max_score,
    count(*) filter (where score < {{ var('risk_threshold_medium') }}) as low_call_count,
    count(*) filter (
        where score >= {{ var('risk_threshold_medium') }} and score < {{ var('risk_threshold_high') }}
    ) as medium_call_count,
    count(*) filter (
        where score >= {{ var('risk_threshold_high') }} and score < {{ var('risk_threshold_critical') }}
    ) as high_call_count,
    count(*) filter (where score >= {{ var('risk_threshold_critical') }}) as critical_call_count
from calls
group by 1, 2, 3
