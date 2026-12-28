-- One row per call: a re-scored call keeps only its latest score.
select distinct on (call_id)
    call_id,
    score,
    scored_at
from {{ source('eso', 'call_risk_scores') }}
order by call_id, scored_at desc, score desc
