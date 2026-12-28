select
    id as risk_event_id,
    call_id,
    rule_id,
    category
from {{ source('eso', 'risk_events') }}
