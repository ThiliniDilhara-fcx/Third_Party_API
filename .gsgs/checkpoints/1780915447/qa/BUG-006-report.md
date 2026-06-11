# Bug Report — BUG-006 (NOT FIXED)

| Field | Value |
|---|---|
| **ID** | BUG-006 |
| **Jira** | SCRUM-15 |
| **Title** | `change-plan` fixed→PAYG returns HTTP 500 for the business-condition error `REFUND_FAILED` (should be 4xx) |
| **Severity / Priority** | S4 / Low |
| **Status** | OPEN — retest 2026-06-08: **NOT FIXED** |
| **Endpoint** | `POST /api/v1/third-party/subscriptions/change-plan` |
| **Environment** | `https://sw.api.test.bethelnet.au/api/v1/third-party` |
| **Reporter** | thilini@futurecx.com |

## Preconditions
- Authenticated account on a **fixed** plan whose original Stripe payment intent has **already been fully refunded** (occurs after a prior fixed→PAYG / refund cycle).

## Request
```
POST /api/v1/third-party/subscriptions/change-plan
Authorization: Bearer <jwt>
Content-Type: application/json

{ "newPlanId": "08ff3d51-43e6-41b6-9ae3-e4e52be74527",   // payg
  "successUrl": "https://dashboard.test/billing/success",
  "cancelUrl":  "https://dashboard.test/billing/cancelled" }
```

## Expected
A handled **4xx** (e.g. 409 CONFLICT / 422 UNPROCESSABLE_ENTITY) for a documented business-condition error code. `REFUND_FAILED` is one of the 4 documented change-plan error codes.

## Actual — `HTTP 500`
```json
{"error":{"code":"REFUND_FAILED",
  "message":"Refund failed: Original payment pi_... has no refundable balance (already fully refunded)",
  "retryHint":"contact-support"}}
```

## Evidence (live, 2026-06-08)
| Account | Plan | Payment Intent | Result |
|---|---|---|---|
| fcxdev24 | 100gb_1m (active) | `pi_3TeU2N…` | 🔴 HTTP 500 REFUND_FAILED |
| fcxdev10 | 100gb_1m (active) | `pi_3Tg0Gw…` | 🔴 HTTP 500 REFUND_FAILED |

## Scope / Notes
- **Happy path is fine:** fixed→PAYG with a *refundable* payment returns `200` + `setupIntentClientSecret` + refund proration (`note: fixed-to-payg`, negative `netCents`). Verified on fcxdev18 and fcxdev10. The defect is **only** the error-path HTTP status.
- Returning `500` for an expected, documented business condition mis-signals a server crash to clients and monitoring; the already-refunded state is normal, not a server fault.

## Recommendation
Map `REFUND_FAILED` (already-refunded / no refundable balance) to `409 CONFLICT` or `422 UNPROCESSABLE_ENTITY` with the same error body; reserve `500` for genuine unexpected failures.

---
_Retest history: 2026-06-04 found (S3) → 2026-06-08 #1 (fcxdev24) still 500 → #2 (fcxdev18) happy path 200, reclassified S4 → #3 (fcxdev10) 2nd live repro of the 500 edge._
