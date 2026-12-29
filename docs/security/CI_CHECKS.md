# Security checks in CI

> Technical reference for [Ethical Sales Oracle](../../README.md).

The [security workflow](../../.github/workflows/security.yml) runs on pushes, pull requests and a daily schedule:

| Check                | Tool                                                                    | Fails on                                                        |
| -------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| Secrets scan         | Gitleaks                                                                | Any committed credential matching ESO-specific or default rules |
| Node.js dependencies | `pnpm audit`                                                            | High or critical CVEs                                           |
| Python dependencies  | `pip-audit`                                                             | Any known CVE                                                   |
| SAST                 | Semgrep: OWASP Top 10, Express, JavaScript, TypeScript and Python rules | Any finding                                                     |
| Container scan       | Trivy                                                                   | High or critical OS/package CVEs in the Docker image            |

See [`owasp-review.md`](owasp-review.md) and [`rbac-matrix.md`](rbac-matrix.md) for the full security posture.
