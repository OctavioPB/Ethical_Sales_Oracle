# Contributing

The project rules are in [planning/CLAUDE.md](planning/CLAUDE.md) and the decisions in
[docs/adr](docs/README.md#architecture-decisions). This page is the short path through them.

## Set up

```bash
pnpm install                                  # Node 20 or later, pnpm 9
python -m venv .venv                          # Python 3.11
source .venv/bin/activate                     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python -m spacy download en_core_web_sm
python -m spacy download es_core_news_sm
docker compose up -d                          # the app, at http://localhost:5173
```

More detail is in [Setup](docs/SETUP.md), and the tests are described in [Testing](docs/DEVELOPMENT.md).

## Checks before a commit

```bash
pnpm lint && pnpm format:check
pnpm test
pytest tests/unit/ tests/regression/ tests/integration/
```

Database tests are skipped unless `ESO_TEST_DATABASE_URL` is set. CI always runs them. Set it only to a
throwaway database, because the tests write to it.

## Where things go

| Area                              | Code                           | Tests                                     |
| --------------------------------- | ------------------------------ | ----------------------------------------- |
| API endpoints                     | `api/src/routes/`              | Next to the code; roles in `rbac.test.ts` |
| API queries                       | `api/src/db/`                  | `*.db.test.ts` next to the code           |
| Dashboard                         | `dashboard/src/`               | Next to the code                          |
| Detection rules                   | `services/nlp-engine/rules/`   | `tests/unit/`, `tests/regression/`        |
| Prompts                           | `services/nlp-engine/prompts/` | `tests/unit/`                             |
| Redaction, scoring, transcription | `services/`                    | `tests/unit/`                             |
| Pipelines                         | `infra/airflow/dags/`          | `tests/integration/`                      |
| Database changes                  | `infra/docker/postgres/init/`  | `tests/database/`                         |
| Reports                           | `analytics/models/`            | dbt tests next to the models              |

## Rules worth repeating

- A bug fix comes with a test that fails without it.
- Phrases belong in the YAML rule files, never in code. Compliance must approve a change to their wording.
- Never edit a prompt version that has been used. Add a new one ([ADR-002](docs/adr/ADR-002-llm-prompt-versioning.md)).
- Every API endpoint that returns data checks the role. Add it to `rbac.test.ts` and to the [role matrix](docs/security/rbac-matrix.md).
- Database scripts must be safe to run twice. Number new ones after the last.
- Read [BRAND.md](planning/BRAND.md) before you change the interface. Use its tokens, not fixed colours.
- Never log a transcript. Never commit secrets, personal data or real calls: this repository is public.
- A decision that is hard to undo gets an ADR.
- Do not describe a planned feature as if it worked.

## Commits

Branch from `master` and open a pull request; merge once CI passes. Use conventional commits:
`feat(scope): …`, `fix(scope): …`, `docs: …`, `chore: …`.
