select
    id as flag_id,
    call_id,
    -- NULL and {} both mean the supervisor did not say which rule was wrong.
    coalesce(rule_ids, '{}'::text[]) as rule_ids
from {{ source('eso', 'false_positive_flags') }}
