# Test Plan — Third-Party API

| Field | Value |
|-------|-------|
| Project | Third-Party-API (developer integration) |
| Version | proration release (2026-05-25) |
| Author | thilini@futurecx.com (QA, Phase 5) |
| Date | 2026-06-03 |
| Status | Active |
| Source doc | Third-Party-API-Reference.md (37 endpoints / 11 modules) |

---

## 1. Scope

### In Scope (33 public-facing endpoints across 9 modules)

| Module | Endpoints under test | Auth |
|--------|----------------------|------|
| Auth | `/auth/social/challenge`, `/auth/social/verify`, `/auth/challenge`, `/auth/verify`, `/auth/setup/challenge`, `/auth/setup`, `/auth/me` | public + JWT |
| Registry | `/registry/check-status`, `/registry/prepare` | public |
| Plan catalog | `GET /plans`, `/admin/plans` (CRUD, negative-only — non-admin wallet) | public + JWT/admin |
| Subscriptions | `/subscriptions/me`, `POST /subscriptions`, `/subscriptions/change-plan`, `/subscriptions/cancel`, `/subscriptions/scheduled-change/cancel` | JWT (+ZKP) |
| API keys | `POST /api-keys`, `GET /api-keys`, `DELETE /api-keys/:id`, `/api-keys/:id/regenerate` | JWT (+ZKP+sub) |
| Files | `/files/upload`, `GET /files`, `GET /files/:fileId`, `/files/:fileId/download`, `DELETE /files/:fileId` | ApiKey `tpk_` |
| Dashboard | `/dashboard/overview`, `/dashboard/usage`, `/dashboard/keys`, `/dashboard/invoices` | JWT |
| Stripe webhook | `POST /webhooks/third-party/stripe` (signature-rejection security only) | Stripe sig |
| Error format | cross-cutting: both envelope dialects, fast-check fuzzing | — |

### Out of Scope
- **Internal service-to-service endpoints** (`/internal/keys/validate`, `/internal/quota/check`, `/internal/usage/*`) — docker-network only, not gateway-proxied.
- **On-chain ZKP setup** (`/auth/setup` happy path) — assumed `zkp_setup_completed = true` for the seeded account; only the 403/401 gating paths are exercised.
- **Stripe card entry automation** — manual gate only (see §7).
- **Admin catalog mutation** — our wallet is not on `THIRD_PARTY_ADMIN_WALLETS`; admin routes are tested for rejection, never to mutate the live catalog.
- **Subscription cancel happy-path** — would tear down the sub the file tests depend on; flagged as a dedicated-account / manual test.

---

## 2. Test Types

| Type | Tool | Who | When |
|------|------|-----|------|
| API functional (happy + 400 + 401/403 + 404) | TypeScript + Jest + axios | QA | every run |
| Auth-scheme coverage (Bearer JWT + ApiKey tpk_) | axios client (`api-client.ts`) | QA | every run |
| Envelope-dialect normalization (A vs B) | `response-normalizer.ts` | QA | every run |
| Rate-limit header contract | Jest assertions on `X-RateLimit-*` | QA | file suite |
| Webhook signature security | Jest negative tests | QA | every run |
| Property-based / fuzz | fast-check | QA | error-format suite |
| Manual Stripe checkout | browser + poll `/subscriptions/me` | QA + user | on demand (`MANUAL_CHECKOUT=true`) |

> No browser/Playwright UI tests — this is an API-only project.

---

## 3. Test Environment

| Setting | Value |
|---------|-------|
| Gateway host | `https://sw.api.test.bethelnet.au` |
| API prefix | `/api/v1/third-party` (appended by the client) |
| Webhook path | `/webhooks/third-party/stripe` (absolute) |
| JWT auth | `Authorization: Bearer <jwt>` (lives ~2h, refresh in `.env.test`) |
| ApiKey auth | `Authorization: ApiKey tpk_<secret>` (file routes) |
| Correlation | `X-Correlation-ID` captured on every response |

### Test Accounts

| Role | Wallet / Email | Notes |
|------|----------------|-------|
| Developer | `0x84cd52c2…2c39` / `thilidil224@gmail.com` | JWT in `.env.test`; assumed ZKP-complete + active sub |
| API key | minted at runtime via `POST /api-keys`, or reuse `API_KEY_ID` | secret shown once; suite caches + revokes on teardown |

---

## 4. Script Inventory

| # | Spec | TC count | Module |
|---|------|----------|--------|
| 1 | tests/api/auth.spec.ts | 12 | Auth |
| 2 | tests/api/registry.spec.ts | 5 | Registry |
| 3 | tests/api/plan-catalog.spec.ts | 5 | Plans |
| 4 | tests/api/subscriptions.spec.ts | 13 | Subscriptions |
| 5 | tests/api/api-keys.spec.ts | 10 | API keys |
| 6 | tests/api/files.spec.ts | 16 | Files |
| 7 | tests/api/dashboard.spec.ts | 8 | Dashboard |
| 8 | tests/api/stripe-webhook.spec.ts | 3 | Webhook |
| 9 | tests/api/error-format.spec.ts | 8 | Error format |

**Total: 80 test cases.** Run `npm run test:report` to refresh pass/fail in BUG_REPORT.md.

---

## 5. Risk Register

| Risk | Impact | Mitigation |
|------|--------|-----------|
| JWT expiry (~2h) | 401 across JWT suites | `assertJwtAlive()` fails fast with a "paste fresh JWT_TOKEN" message; token read from `.env.test` |
| API key secret shown once | reused `API_KEY_ID` gives no secret | suite mints a fresh `tpk_` at setup, caches it, revokes on teardown |
| ZKP infra unavailable in test | upload 5xx | upload test tolerates documented ZKP/IPFS 5xx codes and warns instead of false-failing |
| Registry RPC down on test env | `/registry/check-status` 500 | TC-REG-001 stays strict → surfaces as a real finding in BUG_REPORT |
| Non-idempotent test data | 409 on re-run | `runId()` suffix on all created keys/resources |
| Stripe card automation | cannot script | `MANUAL_CHECKOUT` gate: print URL, poll `/subscriptions/me` |
| Cancelling the active sub | breaks file tests | cancel happy-path excluded from automated run |
| Two envelope dialects | brittle assertions | `response-normalizer.ts` reads both shapes |

---

## 6. Entry / Exit Criteria

### Entry
- [x] API reference available (Third-Party-API-Reference.md)
- [ ] Fresh JWT in `qa/.env.test` (replace expired token before each run)
- [x] Gateway reachable (`GET /plans` 200)
- [x] Seeded account has active sub + ZKP complete (for key/file suites)

### Exit
- [ ] All planned tests executed (80)
- [ ] Pass rate ≥ 90% (excluding env-infra warns)
- [ ] No open S1/S2 bugs
- [ ] BUG_REPORT.md updated, failures triaged into BUG-NNN
- [ ] TEST_CASES.md execution summary updated

---

## 7. Manual Stripe Checkout Procedure

1. In `qa/.env.test` set `MANUAL_CHECKOUT=true` (optionally set `CHECKOUT_PLAN_CODE`).
2. Run `npm run test:checkout`.
3. TC-SUB-006 prints the Stripe Checkout URL and pauses, polling `/subscriptions/me`.
4. Open the URL, pay with a Stripe test card (`4242 4242 4242 4242`).
5. The test detects `subscription.status === "active"` and passes; otherwise it times out (10 min) with a clear message.
6. With `MANUAL_CHECKOUT=false` (default/CI) the test only asserts a `redirectUrl` is returned and stops — no manual step.
