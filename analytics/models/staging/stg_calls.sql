select
    call_id,
    -- The pipeline writes 'EU' while the seed data uses 'eu'.
    lower(region) as region,
    lower(desk_id) as desk_id,
    (started_at at time zone 'utc')::date as call_date
from {{ source('eso', 'calls') }}
