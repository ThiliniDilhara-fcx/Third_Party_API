# Bug Report

| Field | Value |
|-------|-------|
| Project | Third-Party-API |
| Version | proration release (2026-05-25) |
| QA Engineer | ayesha@futurecx.com |
| Environment | https://sw.api.test.bethelnet.au/api/v1/third-party |
| Last run | 2026-06-03 (active-sub account, JWT live) |

---

## Test Run Summary

| Metric | Count |
|--------|-------|
| Total tests | 80 |
| Passed | 76 |
| Failed | 4 |
| Pass rate | 95.0% |

All 4 failures map to logged bugs (no test defects remain):
- TC-REG-001 → BUG-001 (SCRUM-9)
- TC-KEY-006 / TC-KEY-008 → BUG-003
- TC-AUTH-004 → BUG-004

> TC-SUB-006 (Stripe checkout) verified end-to-end manually — checkout URL → payment → subscription `active`.

---

## Severity Guide

- **S1 Critical:** auth bypass, data loss, crash
- **S2 High:** major feature broken, no workaround
- **S3 Medium:** wrong behaviour, workaround exists
- **S4 Low:** cosmetic / minor

---

## Failing Tests (triage into BUG-NNN below)

- TC-REG-001 — `GET /registry/check-status` returns 500 instead of 200 → BUG-001
- TC-SUB-006 / TC-SUB-007..010 — `POST /subscriptions/change-plan` returns 500 (DB schema) → BUG-002

---

## Bugs

### BUG-001: `GET /registry/check-status` returns 500 INTERNAL (S2)
- Jira: [SCRUM-9](https://sithumravishka1.atlassian.net/browse/SCRUM-9) — assigned to Sithum Ravishka
- Test Case: TC-REG-001
- Endpoint: `GET /api/v1/third-party/registry/check-status`
- Expected: `200` with registry status payload (per API reference)
- Actual: `500 INTERNAL` — `"Failed to read registry"`. Registry RPC read appears to fail server-side.
- Status: OPEN

### BUG-002: `POST /subscriptions/change-plan` returns 500 — missing DB column (S2)
- Jira: [SCRUM-10](https://sithumravishka1.atlassian.net/browse/SCRUM-10) — assigned to Sithum Ravishka
- Test Case: TC-SUB-006 (checkout-via-change-plan), affects TC-SUB-007..010
- Endpoint: `POST /api/v1/third-party/subscriptions/change-plan`
- URL: `POST https://sw.api.test.bethelnet.au/api/v1/third-party/subscriptions/change-plan`
- Headers: `Authorization: Bearer <jwt>`, `Content-Type: application/json`
- Request body:
  ```json
  {
    "newPlanId": "84ccf9d0-5da3-420c-9020-b918901fcd45",
    "successUrl": "https://dashboard.test/billing/success",
    "cancelUrl": "https://dashboard.test/billing/cancelled"
  }
  ```
- Prereq: account whose current/cancelled plan is in grace (e.g. `thilidil224@gmail.com` / `0x84cd…2c39`, cancelled `1tb_3m` in grace).
- Expected: `200` with Stripe `redirectUrl` (proration checkout), OR a documented 4xx code.
- Actual: `500 INTERNAL` — `{"error":{"code":"INTERNAL","message":"column \"proration_replaces_subscription_id\" does not exist"}}`. A proration migration has not been applied to the test DB.
- Impact: **Blocks the entire manual Stripe checkout flow** — an account in grace cannot start a new sub (`409 IN_GRACE`) and cannot change plan (this 500), so no checkout URL can be generated.
- Status: OPEN

### BUG-003: `POST /api-keys/:id/regenerate` returns a NEW key id and orphans the old row (S3)
- Jira: [SCRUM-11](https://sithumravishka1.atlassian.net/browse/SCRUM-11) — assigned to Sithum Ravishka
- Test Case: TC-KEY-006 / TC-KEY-008
- Endpoint: `POST /api/v1/third-party/api-keys/:id/regenerate`
- Repro: create key A → regenerate(A) returns a different id B → `GET /api-keys` lists both A and B → `DELETE A` → `404 "Key not found or already revoked"`; `DELETE B` → 200.
- Expected: doc says *"Rotates the secret"* → same id A with a fresh secret; or, if a new row is intended, the revoked row A should not stay listed.
- Actual: regenerate replaces the row (new id B) and soft-revokes A; A lingers in the list but is un-deletable. The changing id breaks clients that key off the api-key id across a rotation.
- Status: OPEN

### BUG-004: `POST /auth/social/challenge` returns `expiresAt` as a number, not ISO string (S4)
- Jira: [SCRUM-12](https://sithumravishka1.atlassian.net/browse/SCRUM-12) — assigned to Sithum Ravishka
- Test Case: TC-AUTH-004
- Endpoint: `POST /api/v1/third-party/auth/social/challenge`
- Expected: `expiresAt` as ISO-8601 string (`"2026-05-11T12:35:00.000Z"`) per the API reference example.
- Actual: returned as a unix-seconds **number** (`1780487745`). Inconsistent with other endpoints' ISO timestamps; breaks typed clients.
- Status: OPEN

---

## QA Sign-Off

- [ ] All S1/S2 bugs VERIFIED fixed
- [ ] Deferred bugs approved by PM
- [ ] Pass rate >= 90%
