with latest_review as (
    -- A correction is a new row, so only the last one counts.
    select distinct on (assignment_id)
        assignment_id,
        verdict,
        source
    from {{ source('eso', 'call_reviews') }}
    order by assignment_id, review_id desc
)

select
    assignments.assignment_id,
    assignments.call_id,
    assignments.call_date,
    assignments.queue,
    assignments.slot,
    assignments.score,
    latest_review.verdict,
    latest_review.source
from {{ source('eso', 'review_assignments') }} as assignments
left join latest_review on assignments.assignment_id = latest_review.assignment_id
