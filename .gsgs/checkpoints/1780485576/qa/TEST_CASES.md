# Test Cases — Third-Party API

| Field | Value |
|-------|-------|
| Project | Third-Party-API |
| Total TCs | 80 |
| Generated from | Third-Party-API-Reference.md |
| Stack | TypeScript + Jest + axios + fast-check |

Each TC-ID appears in its spec for traceability. Run `npm run test:report` to refresh results, then triage failures into BUG_REPORT.md.

---

## Auth — `tests/api/auth.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-AUTH-001 | Profile read with valid JWT | GET /auth/me | 200 + profile, correlation id |
| TC-AUTH-002 | No JWT | GET /auth/me | 401 AUTH_REQUIRED |
| TC-AUTH-003 | Malformed JWT | GET /auth/me | 401 |
| TC-AUTH-004 | Issue social nonce | POST /auth/social/challenge | 200 + nonce/message |
| TC-AUTH-005 | Bad address | POST /auth/social/challenge | 400 VALIDATION |
| TC-AUTH-006 | Missing account | POST /auth/social/challenge | 400 VALIDATION |
| TC-AUTH-007 | Empty body | POST /auth/social/verify | 400 VALIDATION |
| TC-AUTH-008 | Fabricated nonce/sig | POST /auth/social/verify | 401 CHALLENGE_INVALID/SIGNATURE_INVALID |
| TC-AUTH-009 | EIP-712 challenge | POST /auth/challenge | 200 + typed payload |
| TC-AUTH-010 | Missing address | POST /auth/challenge | 400 VALIDATION |
| TC-AUTH-011 | Fabricated sig | POST /auth/verify | 400/401 |
| TC-AUTH-012 | ZKP setup challenge no JWT | POST /auth/setup/challenge | 401 AUTH_REQUIRED |

## Registry — `tests/api/registry.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-REG-001 | Registration status | GET /registry/check-status | 200 (per doc) — **currently 500 on test env, see BUG** |
| TC-REG-002 | Bad address | GET /registry/check-status | 400 VALIDATION |
| TC-REG-003 | Missing account | GET /registry/check-status | 400 VALIDATION |
| TC-REG-004 | Prepare register | POST /registry/prepare | 200 OR 503/500 |
| TC-REG-005 | Missing account | POST /registry/prepare | 400 VALIDATION |

## Plan catalog — `tests/api/plan-catalog.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-PLAN-001 | List enabled plans | GET /plans | 200 + full plan shape |
| TC-PLAN-002 | Only enabled plans surface | GET /plans | every plan enabled |
| TC-PLAN-003 | Admin list no JWT | GET /admin/plans | 401/403 |
| TC-PLAN-004 | Non-admin list | GET /admin/plans | 401/403 |
| TC-PLAN-005 | Non-admin create | POST /admin/plans | 401/403 (no mutation) |

## Subscriptions — `tests/api/subscriptions.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-SUB-001 | Effective sub envelope | GET /subscriptions/me | 200 + subscription/scheduledChange |
| TC-SUB-002 | No JWT | GET /subscriptions/me | 401 AUTH_REQUIRED |
| TC-SUB-003 | No JWT | POST /subscriptions | 401 |
| TC-SUB-004 | Missing fields | POST /subscriptions | 400 VALIDATION |
| TC-SUB-005 | Unknown planId | POST /subscriptions | 404 NOT_FOUND / 409 CONFLICT |
| TC-SUB-006 | Fixed-plan checkout (MANUAL gate) | POST /subscriptions | 200 redirectUrl / 409 if subbed |
| TC-SUB-007 | No JWT | POST /change-plan | 401 |
| TC-SUB-008 | Missing newPlanId | POST /change-plan | 400 VALIDATION |
| TC-SUB-009 | Unknown plan | POST /change-plan | 404/409 stable code |
| TC-SUB-010 | Same plan guard | POST /change-plan | 409 SAME_PLAN |
| TC-SUB-011 | No JWT | POST /subscriptions/cancel | 401 |
| TC-SUB-012 | No JWT | POST /scheduled-change/cancel | 401 |
| TC-SUB-013 | No scheduled change | POST /scheduled-change/cancel | 404 NO_SCHEDULED_CHANGE |

## API keys — `tests/api/api-keys.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-KEY-001 | No JWT | POST /api-keys | 401 AUTH_REQUIRED |
| TC-KEY-002 | Create key | POST /api-keys | 201 + tpk_ secret once |
| TC-KEY-003 | List keys (no secret leak) | GET /api-keys | 200, no secret field |
| TC-KEY-004 | No JWT | GET /api-keys | 401 |
| TC-KEY-005 | Created key in list | GET /api-keys | id present |
| TC-KEY-006 | Regenerate | POST /api-keys/:id/regenerate | 200 + new secret |
| TC-KEY-007 | Regenerate unknown | POST /api-keys/:id/regenerate | 400/404 |
| TC-KEY-008 | Revoke | DELETE /api-keys/:id | 200 success |
| TC-KEY-009 | Revoke unknown | DELETE /api-keys/:id | 404 NOT_FOUND |
| TC-KEY-010 | No JWT | DELETE /api-keys/:id | 401 |

## Files — `tests/api/files.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-FILE-001 | No Authorization | GET /files | 401 API_KEY_REQUIRED |
| TC-FILE-002 | Bearer instead of ApiKey | GET /files | 401 API_KEY_INVALID |
| TC-FILE-003 | Bogus tpk_ secret | GET /files | 401 API_KEY_INVALID |
| TC-FILE-004 | No tpk_ prefix | GET /files | 401 API_KEY_INVALID |
| TC-FILE-005 | List files + RL headers | GET /files | 200 {success,data} + X-RateLimit-* |
| TC-FILE-006 | No file field | POST /files/upload | 400 VALIDATION |
| TC-FILE-007 | Upload small file | POST /files/upload | 201 + 0x fileId + claim (tolerates ZKP infra 5xx) |
| TC-FILE-008 | Malformed fileId | GET /files/:fileId | 400 |
| TC-FILE-009 | Unknown fileId | GET /files/:fileId | 404 {success:false} |
| TC-FILE-010 | Metadata for uploaded | GET /files/:fileId | 200 {success,data} |
| TC-FILE-011 | Malformed fileId | POST /files/:fileId/download | 400 VALIDATION |
| TC-FILE-012 | Unknown fileId | POST /files/:fileId/download | 404 NOT_FOUND/CLAIM_MISSING |
| TC-FILE-013 | Claim/URL mismatch | POST /files/:fileId/download | 400 CLAIM_FILE_MISMATCH |
| TC-FILE-014 | Delete unknown | DELETE /files/:fileId | 404 (idempotent) |
| TC-FILE-015 | Delete uploaded | DELETE /files/:fileId | 200 {success,data} |
| TC-FILE-016 | RL header contract | GET /files | X-RateLimit-Remaining ≤ Limit |

## Dashboard — `tests/api/dashboard.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-DASH-001 | Overview | GET /dashboard/overview | 200 + apiKeys counters |
| TC-DASH-002 | No JWT | GET /dashboard/overview | 401 AUTH_REQUIRED |
| TC-DASH-003 | Usage | GET /dashboard/usage | 200 + usage array |
| TC-DASH-004 | No JWT | GET /dashboard/usage | 401 |
| TC-DASH-005 | Keys alias | GET /dashboard/keys | 200 keys list |
| TC-DASH-006 | No JWT | GET /dashboard/keys | 401 |
| TC-DASH-007 | Invoices widened enums | GET /dashboard/invoices | 200, refunds negative, proration planCode null |
| TC-DASH-008 | No JWT | GET /dashboard/invoices | 401 |

## Stripe webhook — `tests/api/stripe-webhook.spec.ts`

| TC-ID | Description | Endpoint | Expected |
|-------|-------------|----------|----------|
| TC-HOOK-001 | Missing signature | POST /webhooks/third-party/stripe | 4xx |
| TC-HOOK-002 | Invalid signature | POST /webhooks/third-party/stripe | 4xx |
| TC-HOOK-003 | Empty body + bogus sig | POST /webhooks/third-party/stripe | 4xx |

## Error format — `tests/api/error-format.spec.ts`

| TC-ID | Description | Scope | Expected |
|-------|-------------|-------|----------|
| TC-ERR-001 | Dialect A 400 | /auth/social/challenge | error.code + error.message |
| TC-ERR-002 | Dialect A 401 | /subscriptions/me | AUTH_REQUIRED |
| TC-ERR-003 | File 401 code | /files | API_KEY_REQUIRED |
| TC-ERR-004 | Wrong method | DELETE /plans | 404/405 |
| TC-ERR-005 | Unknown route | /this-route-does-not-exist | 404 |
| TC-ERR-006 | Fuzz challenge | property-based | junk → 400 VALIDATION w/ code |
| TC-ERR-007 | Fuzz registry | property-based | never 5xx; parseable code |
| TC-ERR-008 | Fuzz junk Bearer | property-based | always 401 |

---

## Requirements Traceability Matrix (RTM)

| Module (req) | TC-IDs | Covered |
|--------------|--------|---------|
| Auth + ZKP gating | TC-AUTH-001..012 | ✓ |
| Registry helpers | TC-REG-001..005 | ✓ |
| Plan catalog + admin gating | TC-PLAN-001..005 | ✓ |
| Subscriptions + proration + checkout | TC-SUB-001..013 | ✓ |
| API key lifecycle | TC-KEY-001..010 | ✓ |
| File CRUD + ApiKey auth + rate limits | TC-FILE-001..016 | ✓ |
| Dashboard reads | TC-DASH-001..008 | ✓ |
| Webhook signature security | TC-HOOK-001..003 | ✓ |
| Error-envelope contract | TC-ERR-001..008 | ✓ |

---

## Test Execution Summary

| Field | Value |
|-------|-------|
| Last run | see BUG_REPORT.md "Test Run Summary" |
| Note | JWT-gated suites require a fresh `JWT_TOKEN` in `.env.test` (tokens live ~2h) |

Run `npm run test:report` to populate, then `node scripts/coverage-check.js`.
