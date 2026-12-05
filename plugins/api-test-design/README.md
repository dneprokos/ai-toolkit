# api-test-design

API test design: generate, update and backfill API test scenario RTMs (requirements traceability matrices) with boundary, validation and OWASP coverage; review requirements against the 8 characteristics of good requirements; REST API design guidance; and an OWASP Top 10 security check.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install api-test-design@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `api-test-design:api-test-scenario-rtm-backfill` | Bootstrap an API Test Scenario RTM from EXISTING tests when no RTM file exists yet. |
| skill | `api-test-design:api-test-scenario-rtm-generator` | Generate a new API Test Scenario RTM (Requirements Traceability Matrix) file from a prompt, OpenAPI spec, or controller source. |
| skill | `api-test-design:api-test-scenario-rtm-updater` | Review, sync, and update API Test Scenario RTM files. |
| skill | `api-test-design:owasp-security-check` | Security audit guidelines for web applications and REST APIs based on OWASP Top 10 and web security best practices. |
| skill | `api-test-design:requirements-reviewer` | Review software requirements against the 8 Key Characteristics of Good Requirements (Clear, Complete, Consistent, Verifiable, Feasible, Traceable, Atomic, Positive) and produce a structured report with issues, clarifying questions, a per-requirement grading table, aggregate scores, and top recommendations. |
| skill | `api-test-design:rest-api-design` | Apply REST API design and review best practices: resource-oriented URLs, HTTP methods and idempotency, status codes, query parameters, pagination and versioning strategies, JSON request and error shapes, OpenAPI/Swagger documentation, and production concerns (validation, rate limits, CORS, logging). |

## Notes

- RTM files are written to the project's `requirements/` folder.
- The generator's `config/test-types.json` and `config/validation-rules.json` are shared by the updater and
  backfill skills.
