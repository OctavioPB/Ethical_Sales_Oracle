select
    call_date,
    random_rate,
    unflagged_call_count,
    flagged_call_count,
    unreviewable_call_count
from {{ source('eso', 'review_rounds') }}
