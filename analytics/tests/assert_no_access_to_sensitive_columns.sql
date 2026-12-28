-- Fails if the dbt role can read transcript text, free text or who reviewed a call. The retention DAG anonymises only the
-- source tables, so a copy made here would outlive its retention period.
select table_name, column_name
from (
    values
        ('utterances', 'utterance'),
        ('risk_events', 'utterance'),
        ('risk_events', 'matched_phrase'),
        ('llm_prompt_audits', 'rationale_text'),
        ('interventions', 'note'),
        ('false_positive_flags', 'reason'),
        ('review_assignments', 'claimed_by'),
        ('call_reviews', 'reviewer_id'),
        ('review_findings', 'note')
) as sensitive (table_name, column_name)
where has_column_privilege('public.' || table_name, column_name, 'select')
