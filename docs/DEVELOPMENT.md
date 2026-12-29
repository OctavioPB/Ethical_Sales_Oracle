# Testing

> Technical reference for [Ethical Sales Oracle](../README.md).

Install the tools first: see [Setup](SETUP.md#set-up). The conventions for changing the code are in
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Running tests

```bash
# Lint and formatting
pnpm lint && pnpm format:check

# All Node.js tests (API + dashboard unit tests + RBAC audit)
pnpm test

# Python unit tests (NLP engine, PII redactor, phrase matcher)
pytest tests/unit/ -v

# Compliance regression (5 mis-selling scripts must score >= 86)
pytest tests/regression/ -v

# E2E tests (requires running stack)
pnpm test:e2e

# Load test (requires k6 and a staging environment)
# Windows (PowerShell)
k6 run tests/load/k6_load_test.js `
  --env BASE_URL=http://localhost:3001 `
  --env SUPERVISOR_TOKEN=<token>

# macOS / Linux
k6 run tests/load/k6_load_test.js \
  --env BASE_URL=http://localhost:3001 \
  --env SUPERVISOR_TOKEN=<token>
```

| Tests                         | When they run                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Unit, regression, integration | Locally and in CI                                                                                              |
| Database (`tests/database/`)  | In CI. Locally only if `ESO_TEST_DATABASE_URL` is set. Use a throwaway database, because the tests write to it |
| Browser (`tests/e2e/`)        | Skipped unless test tokens are set. They have not run against a staging environment                            |
| Load (`tests/load/`)          | By hand. The [May 2026 results](performance/bottleneck-report.md) are unreliable and must be repeated          |

[CI](../.github/workflows/ci.yml) also builds the dbt models and the Airflow image, and validates the Kubernetes files.
The security checks are listed in [CI_CHECKS.md](security/CI_CHECKS.md).
