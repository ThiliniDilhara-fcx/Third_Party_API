# Bug Report

| Field | Value |
|-------|-------|
| Project | Third-Party-API |
| Version | proration release (2026-05-25) |
| QA Engineer | thilini@futurecx.com |
| Environment | https://sw.api.test.bethelnet.au/api/v1/third-party |
| Last run | 2026-06-03 (active-sub account, JWT live) |

---

## Test Run Summary

| Metric | Count |
|--------|-------|
| Total tests | 82 |
| Passed | 79 |
| Failed | 3 |
| Pass rate | 96.3% |

All 3 failures map to logged bugs (no test defects remain):
- TC-REG-001 → BUG-001 (SCRUM-9, OPEN)
- TC-AUTH-004 → BUG-004 (SCRUM-12, OPEN)
- TC-DASH-007 → BUG-005 (NEW, invoice.amount string vs number)

> TC-SUB-006 / change-plan (Stripe checkout) verified end-to-end manually — checkout URL → payment → activation.
> BUG-002 (change-plan 500) retested 2026-06-04 → VERIFIED FIXED.
> BUG-003 (regenerate) → NOT A BUG (by design), closed.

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
- Actual: `500 INTERNAL` — `{"error":{"code":"INTERNAL","message":"column \"proration_replaces_subscription_id\" does not exist"}}`. A proration migration had not been applied to the test DB.
- Impact: **Blocked the entire manual Stripe checkout flow** — an account in grace could not start a new sub (`409 IN_GRACE`) and could not change plan (this 500), so no checkout URL could be generated.
- **Retest 2026-06-04: VERIFIED FIXED** — `change-plan` now returns `200` with `redirectUrl` + proration `{creditCents:965, chargeCents:7732, netCents:6766, note:"fixed-to-fixed"}`. No 500. Verified by thilini@futurecx.com on `fcxdev24@gmail.com` (100gb_1m in grace → 1tb_3m).
- Status: ✅ VERIFIED FIXED

### BUG-003: `POST /api-keys/:id/regenerate` — CLOSED, NOT A BUG (by design)
- Jira: [SCRUM-11](https://sithumravishka1.atlassian.net/browse/SCRUM-11) — closed as "not a bug"
- Test Case: TC-KEY-006 / TC-KEY-008 (corrected; now passing) + TC-KEY-008b
- Verdict: **Working as designed.** regenerate is revoke-and-replace: returns a NEW active key (same shape as `POST /api-keys`) and soft-revokes the old row. The old key correctly shows `status: revoked` + `revokedAt` (verified), and `DELETE` on it returns 404 via an idempotent revoke guard. Nothing is orphaned.
- Only nit: the doc could note that the key `id` changes on rotation.
- Status: CLOSED — NOT A BUG

### BUG-004: `POST /auth/social/challenge` returns `expiresAt` as a number, not ISO string (S4)
- Jira: [SCRUM-12](https://sithumravishka1.atlassian.net/browse/SCRUM-12) — assigned to Sithum Ravishka
- Test Case: TC-AUTH-004
- Endpoint: `POST /api/v1/third-party/auth/social/challenge`
- Expected: `expiresAt` as ISO-8601 string (`"2026-05-11T12:35:00.000Z"`) per the API reference example.
- Actual: returned as a unix-seconds **number** (`1780487745`). Inconsistent with other endpoints' ISO timestamps; breaks typed clients.
- Status: OPEN

### BUG-005: `GET /dashboard/invoices` returns `amount` as a string, not the documented number (S3)
- Jira: [SCRUM-14](https://sithumravishka1.atlassian.net/browse/SCRUM-14) — assigned to Sithum Ravishka
- Test Case: TC-DASH-007
- Endpoint: `GET /api/v1/third-party/dashboard/invoices`
- Expected: `amount` as a signed **number** (`9.99`; refunds negative) per the API reference.
- Actual: returned as a **string** (`"67.66"`). Breaks `amount < 0` refund checks and typed clients. Surfaced once a real ONETIME/$67.66 invoice was created by the change-plan payment.
- Secondary note: the proration upgrade delta was logged as `type: ONETIME`, `planCode: 1tb_3m` rather than `PRORATION_CHARGE` / `planCode: null`.
- Status: OPEN

---

### BUG-006: change-plan fixed→PAYG returns HTTP 500 for business-condition `REFUND_FAILED` (S3)
- Jira: [SCRUM-15](https://sithumravishka1.atlassian.net/browse/SCRUM-15) — assigned to Sithum Ravishka
- Test Case: ad-hoc change-plan fixed→PAYG
- Endpoint: `POST /api/v1/third-party/subscriptions/change-plan` (newPlanId = payg)
- Expected: a handled 4xx (409/422) for a documented business-condition error code.
- Actual: `500` with `{code: REFUND_FAILED, message: "…no refundable balance (already fully refunded)", retryHint: contact-support}`. Returning 500 for an expected, documented condition mis-signals a crash to clients/monitoring.
- Note: the refund failure itself was a **test-data state** (original PI already fully refunded) — the bug is the HTTP status classification, not the refund logic. Fixed→PAYG happy path could not be verified on this account (refund balance exhausted).
- **Retest 2026-06-08: STILL NOT FIXED** — fixed→PAYG (100gb_1m active) still returns HTTP 500 `REFUND_FAILED` (`pi_3TeU2N… has no refundable balance`). Same condition, still a 500.
- **Retest 2026-06-08 #2 (fresh account fcxdev18): HAPPY PATH WORKS** — fixed→PAYG with a *refundable* payment returns **200** + `setupIntentClientSecret` + `−965¢` refund proration (`fixed-to-payg`). So the 500 is strictly the edge case where the original PI is already fully refunded. **Reclassified S3→S4** (edge-case error-handling: should be 4xx for `REFUND_FAILED`; normal flow is fine).
- **VERIFIED FIXED 2026-06-08 ~11:56** — re-ran the exact edge on fcxdev10 (`100gb_1m` active, `pi_3Tg0Gw…` already refunded): `change-plan → PAYG` now returns **HTTP 422** (was 500). Error code still `REFUND_FAILED` (documented); HTTP status corrected to a 4xx. Fix deployed between the morning run (500) and now.
- Status: ✅ VERIFIED FIXED

### BUG-007: `POST /admin/plans` cannot create plans — fixed→false 409, PAYG→400 raw Alchemy leak (S2)
- Jira: [SCRUM-32](https://sithumravishka1.atlassian.net/browse/SCRUM-32) — assigned to Sithum Ravishka
- Endpoint: `POST /api/v1/third-party/admin/plans`
- Repro (admin JWT, wallet in `THIRD_PARTY_ADMIN_WALLETS`):
  - **Fixed**, brand-new code `zqa_fixed_437962` → `409 "Plan code already exists"` (false; code absent from catalog).
  - **PAYG**, brand-new code `zqa_payg_452061` → `400` leaking raw Alchemy RPC error (`alchemy_requestGasAndPaymasterAndData`, arb-sepolia) incl. internal `policyId d655b078-…`, paymaster sender `0x4836…`, nonce, callData.
- Expected: `201 Created`; `409` only on a genuine duplicate code.
- Root cause: create performs an on-chain plan registration (Alchemy paymaster) that's failing; fixed path masks it as a misleading 409, PAYG path leaks the raw error.
- Impact: admins can't create any plan; misleading error; **info leak** of internal paymaster/on-chain details.
- Note: only `POST` (create) is broken. `PUT /admin/plans/:id` (update) and `PUT /admin/plans/:id/enabled` (toggle) were later tested on the disabled `12` plan (with full restore) and **work correctly** — enable→visible in public catalog, update reflects fields, negatives return 400/404/401 as expected.
- Status: OPEN

### BUG-008: `PUT /admin/plans/:id` silently ignores `storageBytes` & `durationMonths` (S3)
- Jira: [SCRUM-33](https://sithumravishka1.atlassian.net/browse/SCRUM-33) — assigned to Sithum Ravishka
- Endpoint: `PUT /api/v1/third-party/admin/plans/:id`
- Repro (plan `d75af08d-…` "12"): `PUT {durationMonths:3}` → 200 but GET shows `1`; `PUT {storageBytes:10737418240}` → 200 but GET shows `53687091200`. Other fields (name, price, both rate limits, maxFileSize) update fine.
- Expected: apply the change (doc lists `duration` as updatable) OR reject with a clear 4xx.
- Actual: 200 success with the two fields silently dropped, no error/warning — misleads admin into thinking the edit took. Likely bound to the on-chain package (`packageId`).
- Status: OPEN

## QA Sign-Off

- [ ] All S1/S2 bugs VERIFIED fixed
- [ ] Deferred bugs approved by PM
- [ ] Pass rate >= 90%
