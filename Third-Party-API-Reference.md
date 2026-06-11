# Third-Party API Reference

End-to-end API surface for the third-party developer integration. All public traffic enters via the api-gateway and is proxied to `third-party-service` (auth, plans, subscriptions, API keys, dashboard, registry) or `storage-service` (files, gated by API-key auth). Internal endpoints (service-to-service) live inside the docker network only.

## Contents

- [Overview](#overview)
  - [Rate limits](#rate-limits)
  - [Response envelopes](#response-envelopes)
- [Authentication](#authentication)
- [Registry helpers](#registry-helpers)
- [Plan catalog](#plan-catalog)
- [Subscriptions](#subscriptions)
- [API keys](#api-keys)
- [Files](#files)
- [Dashboard reads](#dashboard-reads)
- [Stripe webhook](#stripe-webhook)
- [Internal endpoints (service-to-service)](#internal-endpoints-service-to-service)
- [Error format](#error-format)
- [Subscription state reference](#subscription-state-reference)

---

## Overview

| Layer | Base URL (gateway) | Auth |
|------|--------------------|------|
| Auth / plans / subs / keys / dashboard / registry | `https://<gateway-host>/api/v1/third-party` | `Authorization: Bearer <jwt>` for protected routes |
| Files (developer-facing storage) | `https://<gateway-host>/api/v1/third-party/files` | `Authorization: ApiKey tpk_<secret>` |
| Stripe webhook | `https://<gateway-host>/webhooks/third-party/stripe` | Stripe signature header (`stripe-signature`) |
| Internal (service-to-service) | Inside docker network only: `http://third-party-service:3015/internal` | `x-internal-service-token` header |

**JWT lifecycle:** issued by `/auth/social/verify` or `/auth/verify` for 2 hours (`expiresIn: 7200`). Bound to the developer's Light Account address (`account` claim) and profile id (`sub` claim).

**API keys:** prefixed `tpk_`, full secret shown ONCE on create/regenerate, validated against `third_party.api_keys` (Argon2 hash). Send as `Authorization: ApiKey tpk_…` on file routes.

**Correlation IDs:** the gateway sets `X-Correlation-ID` on every proxied request. Echo it back in your client logs to correlate with server logs.

### Rate limits

Only the **file routes** (`/api/v1/third-party/files/*`) are rate-limited. Limits are applied per-API-key (keyed on `SHA-256(secret)`) with a 60-second sliding window, backed by Redis (with in-memory fallback). The limits come from the plan attached to the validated API key:

| Limit | Default for `payg`/`100gb_1m`/`1tb_3m` | Source field |
|-------|----------------------------------------|--------------|
| Uploads per minute (per API key) | 60 / 120 / 240 | `plan.rateLimitUploadsPerMin` |
| Downloads per minute (per API key) | 120 / 240 / 480 | `plan.rateLimitDownloadsPerMin` |
| Global burst per minute (any third-party file endpoint, per API key) | 600 | hard-coded constant |

Each upload counts against the upload limit **and** the burst limit. Same for downloads. Other file endpoints (list/get/delete) count only against the burst limit.

**Response headers** (on every file response):
- `X-RateLimit-Remaining` — calls remaining in the relevant window
- `X-RateLimit-Limit` — the limit currently in effect for this request (upload, download, or burst)

**Response headers on 429** (in addition to the above):
- `Retry-After` — seconds to wait before retrying
- `X-RateLimit-Reset` — unix-seconds timestamp when the window resets

**429 body:**
```jsonc
{
  "error": {
    "message": "Rate limit exceeded",
    "code": "RATE_LIMIT_EXCEEDED_THIRD_PARTY",
    "retryAfter": 42
  }
}
```

Revoking a key clears its counters; regenerating produces a new key hash, so the new key starts fresh.

JWT routes (auth / plans / subscriptions / API-keys / dashboard / registry) have no per-route rate limiter today, only general gateway-level health checks.

### Response envelopes

The third-party-service uses one shape; storage-service's list/get/delete file endpoints use a different legacy shape — important to know when parsing.

```jsonc
// third-party-service success
{ ... fields ... }

// third-party-service error
{ "error": { "code": "VALIDATION", "message": "..." } }

// storage-service file list/get/delete success
{ "success": true, "data": { ... } }

// storage-service file list/get/delete error
{ "success": false, "error": "Human-readable message", "code": "OPTIONAL_CODE" }

// storage-service file upload + download (newer style — matches third-party-service)
{ ... fields ... } | { "error": { "code", "message" } }
```

---

## Authentication

The primary onboarding path is **social login** (Alchemy Account Kit). A secondary direct-EIP-712 path is kept for parity with the rest of the platform.

After authentication, every developer must complete **ZKP setup** once. Endpoints downstream of `/subscriptions/*` and `/api-keys/*` require `zkp_setup_completed = true` on the profile row.

### `POST /api/v1/third-party/auth/social/challenge`

Issues a single-use nonce bound to the claimed Light Account address. No auth required.

```jsonc
// request
{ "account": "0x483Fb..." }

// 200
{
  "account": "0x483fb...",
  "nonce": "<64-hex>",
  "message": "Bethel ZKP Storage social-verify\nAccount: 0x...\nNonce: ...\nIssuedAt: ...",
  "expiresAt": "2026-05-11T12:35:00.000Z"
}
```

**Errors:** `400 VALIDATION` (invalid address).

### `POST /api/v1/third-party/auth/social/verify`

Validates the nonce + signature, upserts the profile, returns a JWT.

```jsonc
// request
{
  "authToken": "<account-kit oauth token, metadata only>",
  "email": "developer@example.com",
  "provider": "google",                  // google | facebook | apple | github | alchemy | email
  "account": "0x483Fb...",               // Light Account smart wallet
  "nonce": "<from /challenge>",
  "signature": "0x...",                  // wallet signature over the v1 social message
  "name": "Optional Display Name"
}

// 200
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 7200,
  "profile": {
    "id": "<uuid>",
    "walletAddress": "0x483fb...",
    "email": "developer@example.com",
    "displayName": "Developer",
    "zkpSetupCompleted": false
  }
}
```

**Errors:** `400 VALIDATION`, `401 CHALLENGE_INVALID`, `401 SIGNATURE_INVALID`, `500 INTERNAL`.

### `POST /api/v1/third-party/auth/challenge` *(direct EIP-712 alternative)*

Issues a typed EIP-712 challenge for any externally-owned wallet.

```jsonc
// request
{ "address": "0x..." }

// 200
{
  "nonce": "<64-hex>",
  "domain":     { ... EIP-712 domain },
  "types":      { ... EIP-712 types },
  "primaryType": "...",
  "message":    { ... typed payload },
  "expiresAt":  "..."
}
```

### `POST /api/v1/third-party/auth/verify`

```jsonc
// request
{
  "address":     "0x...",
  "signature":   "0x...",
  "nonce":       "<from /challenge>",
  "email":       "optional@example.com",
  "displayName": "Optional"
}

// 200 — same shape as /auth/social/verify
```

**Errors:** `400 VALIDATION`, `401 AUTH_INVALID`.

### `POST /api/v1/third-party/auth/setup/challenge` 🔒 *JWT*

Issues a nonce for the **ZKP setup signing message**. The setup signature is held against replay by the nonce (ECDSA over secp256k1 is RFC-6979 deterministic).

```jsonc
// request
{ "smartAccountAddress": "0x..." }

// 200
{
  "nonce": "<64-hex>",
  "message": "Bethel ZKP Storage setup\nSmartAccount: ...\nNonce: ...\nIssuedAt: ...",
  "expiresAt": "...",
  "smartAccountAddress": "0x..."
}
```

### `POST /api/v1/third-party/auth/setup` 🔒 *JWT*

Verifies the signature, derives ECIES keys, and registers the developer's pubkey on the on-chain UserRegistry. **Must succeed before any subscription or API-key endpoint.**

```jsonc
// request
{
  "signature": "0x...",
  "smartAccountAddress": "0x...",
  "nonce": "<from setup/challenge>",
  "email": "optional@example.com"
}

// 200
{
  "source": "registered" | "already-registered",
  "eciesPubKey": "0x04...",
  "smartAccountAddress": "0x...",
  "registerTxHash": "0x...|null",
  "registerError": "string|undefined"
}
```

**Errors:** `400 VALIDATION`, `401 CHALLENGE_INVALID | SIGNATURE_INVALID`, `500 ZKP_SETUP_FAILED`.

### `GET /api/v1/third-party/auth/me` 🔒 *JWT*

Returns the current developer profile.

```jsonc
// 200
{
  "id": "<uuid>",
  "walletAddress": "0x...",
  "email": "...",
  "displayName": "...",
  "emailVerified": false,
  "zkpSetupCompleted": true,
  "createdAt": "2026-05-08T..."
}
```

---

## Registry helpers

Read-only helpers around the on-chain `UserRegistry` contract. Used by the dashboard SPA to drive `register()` from the user's Light Account without exposing the authorizer's private key to the browser. **No auth.**

### `GET /api/v1/third-party/registry/check-status?account=0x…`

```jsonc
// 200
{
  "account": "0x483fb...",
  "isRegistered": false,
  "registry": "0x3524d..."
}
```

### `POST /api/v1/third-party/registry/prepare`

Returns everything the SPA needs to submit `register()` from the Light Account UserOp **except** the account-side ERC-1271 signature (which the SPA produces client-side).

```jsonc
// request
{
  "account": "0x...",
  "deadline": 1747654321   // optional unix seconds; default = now + 1 h
}

// 200
{
  "account": "0x...",
  "nonce": "<uint256 as string>",
  "deadline": "<uint256 as string>",
  "digest": "0x...",
  "authorizerSignature": "0x...",
  "registry": "0x..."
}
```

**Errors:** `400 VALIDATION`, `503 AUTH_NOT_CONFIGURED`, `500 INTERNAL`.

---

## Plan catalog

### `GET /api/v1/third-party/plans` *(public)*

Lists **enabled** plans — what the dashboard's "Pick a plan" grid renders.

```jsonc
// 200
{
  "plans": [
    {
      "id": "<uuid>",
      "code": "payg",
      "name": "Pay As You Go",
      "billingModel": "pay_as_you_go",        // pay_as_you_go | fixed
      "storageBytes": null,                    // null for PAYG (metered)
      "durationMonths": null,                  // null for PAYG (rolling)
      "priceMicros": "0",
      "paygPricePerGbMonthMicros": "10000",
      "rateLimitUploadsPerMin": 60,
      "rateLimitDownloadsPerMin": 120,
      "maxFileSizeBytes": 1073741824,          // 1 GB cap, plan-specific
      "enabled": true,
      "onchainPlanId": 1,
      "packageId": "...",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

### Admin CRUD 🔒 *JWT + admin wallet allowlist*

All under `/api/v1/third-party/admin/plans`. The caller's wallet must appear in `THIRD_PARTY_ADMIN_WALLETS`.

| Method | Path | Description |
|--------|------|-------------|
| `GET`  | `/`         | list ALL plans (incl. disabled) |
| `GET`  | `/:id`      | single plan |
| `POST` | `/`         | create — body matches the plan shape minus `id`/`createdAt`/`updatedAt`; `409 CONFLICT` on duplicate `code` |
| `PUT`  | `/:id`      | update — partial update of price/duration/limits/etc. |
| `PUT`  | `/:id/enabled` | `{ "enabled": true|false }` — toggle catalog visibility |

---

## Subscriptions

All subscription endpoints require: valid JWT + ZKP setup complete.

### `GET /api/v1/third-party/subscriptions/me` 🔒

Source of truth for the dashboard. Returns the **effective** subscription (active OR cancelled-in-grace-fixed) **and** any queued downgrade.

> **🆕 proration:** `scheduledChange` still populates, but the only proration path that still inserts a `scheduled` row during a plan change is **fixed→PAYG via SetupIntent** (when the SetupIntent activator detects a capacity downgrade). Fixed→fixed downgrades are now immediate refunds, not scheduled. Treat `scheduledChange` as informational; don't build new UI flows around it.

```jsonc
// 200 — no subs at all
{ "subscription": null, "scheduledChange": null }

// 200 — active sub
{
  "subscription": {
    "id": "<uuid>",
    "status": "active",
    "inGrace": false,
    "periodStart": "2026-05-11T07:38:47Z",
    "periodEnd":   "2026-08-11T07:38:47Z",
    "quotaBytes":  "1099511627776",   // bigint as string
    "bytesUsed":   "0",
    "stripeSubscriptionId": null,
    "plan": {
      "id": "<uuid>", "code": "1tb_3m", "name": "1 TB / 3 Months",
      "billingModel": "fixed", "storageBytes": 1099511627776, "durationMonths": 3
    }
  },
  "scheduledChange": null
}

// 200 — cancelled fixed plan still in grace, with a downgrade queued
{
  "subscription": {
    "id": "<uuid>",
    "status": "cancelled",
    "inGrace": true,                 // ← dashboard should route through change-plan
    "periodEnd": "2026-08-11T07:38:47Z",
    ...
  },
  "scheduledChange": {
    "id": "<uuid>",
    "status": "scheduled",
    "periodStart": "2026-08-11T07:38:47Z",   // activates when current period ends
    "periodEnd":   "2026-09-11T07:38:47Z",
    "plan": { ..."100gb_1m"... }
  }
}
```

### `POST /api/v1/third-party/subscriptions` 🔒

Starts a new subscription. Routes through Stripe Checkout (fixed plans) or SetupIntent (PAYG).

```jsonc
// request
{
  "planId": "<uuid>",
  "successUrl": "https://dashboard.../billing/success",
  "cancelUrl":  "https://dashboard.../billing/cancelled"
}

// 200 — fixed plan
{
  "redirectUrl": "https://checkout.stripe.com/c/...",
  "pendingSubscriptionId": "<uuid>"
}

// 200 — PAYG
{
  "redirectUrl": null,
  "setupIntentClientSecret": "seti_...",
  "pendingSubscriptionId": "<uuid>"
}
```

**Errors:**
- `400 VALIDATION` — missing planId/successUrl/cancelUrl.
- `404 NOT_FOUND` — plan or profile not found.
- `409 CONFLICT` — `"An active or in-grace subscription already exists"` (use `/change-plan` instead).
- `409 IN_GRACE` — previous fixed plan still in grace window. Includes `error.effectiveUntil` (ISO).
- `409 CONFLICT` — plan disabled.
- `503 STRIPE_NOT_CONFIGURED`.

### `POST /api/v1/third-party/subscriptions/change-plan` 🔒 — **🆕 proration**

Atomic switch from the current subscription to a new one. Behaviour rewritten end-to-end:

- **Fixed↔fixed transitions** prorate by day-fraction. Upgrades take an off-session charge for the delta; downgrades issue a partial refund. Both activate immediately.
- **PAYG→fixed** settles the PAYG meter for the current calendar month first, then charges the new fixed plan on a calendar-month-aligned period (`period_start = utcMonthStart(now)`, `period_end = utcMonthStart(now) + durationMonths`).
- **Fixed→PAYG** issues a refund for unused time on the old fixed plan (capped at the actually-refundable balance on the original Stripe payment intent, walking the `replaces_subscription_id` chain when needed), then activates PAYG. If no card is on file, a SetupIntent is returned and activation is deferred to `setup_intent.succeeded`.
- **PAYG↔PAYG** tier change is a meter settlement then immediate activation; no proration money moves.

**Request body — UNCHANGED:**
```jsonc
{
  "newPlanId":  "<uuid>",
  "successUrl": "https://...",
  "cancelUrl":  "https://..."
}
```

**Success response (200) — additive new fields:**
```jsonc
{
  // ── Legacy fields (still present) ─────────────────────────────────
  "redirectUrl":             "<string | null>",   // Stripe Checkout URL when an upgrade has no card on file
  "setupIntentClientSecret": "<string | null>",   // For PAYG signup paths needing a card
  "pendingSubscriptionId":   "<uuid>",
  "activatesAt":             null,                // ALWAYS null now (see field reference)

  // ── New proration fields ──────────────────────────────────────────
  "proration": {
    "creditCents":   1234,                        // gross credit for unused old-plan time (≥ 0)
    "chargeCents":   2580,                        // gross charge for partial new-plan time (≥ 0)
    "netCents":      1346,                        // chargeCents − creditCents; signed
    "daysRemaining": 21,                          // days left on old sub at cutover (0 for payg→*)
    "daysInPeriod":  31,                          // total days in old period       (0 for payg→*)
    "note":          "fixed-to-fixed"             // fixed-to-fixed | fixed-to-payg | payg-to-fixed | payg-to-payg
  },

  "activationMode": "immediate",                  // immediate | after-checkout
  "activated":      true                          // shortcut: activationMode === "immediate"
}
```

**Field reference:**

| Field | Type | Notes |
|---|---|---|
| `redirectUrl` | `string \| null` | Set when an upgrade has positive net AND no card on file. Send the user to this Stripe Checkout URL. |
| `setupIntentClientSecret` | `string \| null` | Set when switching TO a PAYG plan and no card is on file. Use Stripe.js `confirmCardSetup`. |
| `pendingSubscriptionId` | `string` (uuid) | The new subscription row. May be `pending` or `active` by the time the client reads it. |
| `activatesAt` | `null` | **Always `null` now.** Previously could be a future ISO date for scheduled downgrades. The new flow activates immediately or via Checkout/SetupIntent webhook. Safe to ignore in new code. |
| `proration.creditCents` | `number ≥ 0` | Gross credit owed for unused time on the old plan. `0` when leaving PAYG. |
| `proration.chargeCents` | `number ≥ 0` | Gross charge for the partial new plan. `0` when entering PAYG. |
| `proration.netCents` | `number` (signed) | `chargeCents − creditCents`. **Positive = developer was billed.** **Negative = developer was refunded.** Zero possible for same-price swaps and payg↔payg. |
| `proration.daysRemaining` | `number` | Days remaining on the old sub at cutover. Always `0` for payg→\*. |
| `proration.daysInPeriod` | `number` | Total days in the old sub's period. Always `0` for payg→\*. |
| `proration.note` | enum string | Transition type — drives UX copy. |
| `activationMode` | `"immediate" \| "after-checkout"` | `immediate` = new sub already active, money moved, old sub cancelled. `after-checkout` = `redirectUrl` or `setupIntentClientSecret` returned; activation completes via webhook. |
| `activated` | boolean | `true` iff `activationMode === "immediate"`. |

**Activation-path matrix:**

| netCents | Card on file? | New plan kind | activationMode | Response carries | UX |
|---|---|---|---|---|---|
| `< 0` (refund) | any | any | `immediate` | — | Show "Refunded $X.XX" + summary. New plan already active. |
| `> 0` (charge) | yes | any | `immediate` | — | Show "Charged $X.XX" + summary. New plan already active. |
| `> 0` (charge) | no | fixed | `after-checkout` | `redirectUrl` | Redirect to Stripe Checkout. Activation completes on `checkout.session.completed`. |
| `= 0` | any | any | `immediate` | — | "Plan changed at no cost." |
| any | no | PAYG | `after-checkout` | `setupIntentClientSecret` | Stripe.js `confirmCardSetup`. Activation completes on `setup_intent.succeeded`. |

**Errors — 4 new codes + existing:**

| HTTP | code | When | retryHint | UX |
|---|---|---|---|---|
| **🆕 409** | `PAYMENT_DECLINED` | Off-session charge for the proration delta declined by Stripe (insufficient funds, expired card, 3DS required without session, etc.). Response body carries `stripeDeclineReason`. | `update-card` | "Your card was declined: \<reason\>." Show "Update card" CTA. Developer stays on current plan. |
| **🆕 500** | `REFUND_FAILED` | `stripe.refunds.create` rejected (disputed PI, frozen card, etc.). | `contact-support` | "We couldn't process your refund. Our team has been notified." Operator action required. Developer stays on current plan. |
| **🆕 402** | `PAYMENT_REQUIRED` | Developer was on PAYG and the mid-period meter settlement charge declined — real money owed for usage already consumed. | `update-card` | "Settle your outstanding PAYG balance before changing plans." Their PAYG sub is now `past_due`; API calls blocked until paid. |
| **🆕 503** | `STRIPE_NOT_CONFIGURED` | `THIRD_PARTY_STRIPE_SECRET` missing on the server. Should never occur in production. | — | Generic "Service unavailable". |
| 400 | `VALIDATION` | Missing `newPlanId` / `successUrl` / `cancelUrl`. | — | — |
| 404 | `NO_CURRENT_SUBSCRIPTION` | No effective sub to change from. Use `POST /subscriptions`. | — | — |
| 404 | `NOT_FOUND` | `newPlanId` unknown. | — | — |
| 409 | `CHANGE_IN_PROGRESS` | Another `pending`/`scheduled` row exists for this profile (24 h gate). | — | — |
| 409 | `SAME_PLAN` | Already on that plan. | — | — |
| 409 | `PLAN_QUOTA_TOO_SMALL` | Current `bytes_used > newPlan.storage_bytes`. | — | — |
| 409 | `PLAN_DISABLED` | Target plan disabled. | — | — |
| 500 | `INTERNAL` | Generic unhandled. | — | — |

**Error envelope (consistent across all 4xx/5xx):**
```jsonc
{
  "error": {
    "code":                "<STABLE_CODE>",
    "message":             "<human-readable>",
    "retryHint":           "update-card | retry-now | contact-support",   // when applicable
    "stripeDeclineReason": "insufficient_funds | ...",                     // PAYMENT_DECLINED only
    "effectiveUntil":      "<ISO>"                                          // legacy IN_GRACE only
  }
}
```

**Recommended client handler:**
```ts
async function changePlan(newPlanId: string, successUrl: string, cancelUrl: string) {
  const res = await fetch('/api/v1/third-party/subscriptions/change-plan', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ newPlanId, successUrl, cancelUrl }),
  });
  const body = await res.json();

  if (res.ok) {
    if (body.activated)               return { kind: 'done', proration: body.proration };
    if (body.redirectUrl)             { window.location.href = body.redirectUrl; return { kind: 'pending-checkout' }; }
    if (body.setupIntentClientSecret) return { kind: 'pending-setup', clientSecret: body.setupIntentClientSecret };
  }

  switch (body.error?.code) {
    case 'PAYMENT_DECLINED':  return { kind: 'declined', reason: body.error.stripeDeclineReason, retryHint: body.error.retryHint };
    case 'REFUND_FAILED':     return { kind: 'service-error', retryHint: 'contact-support' };
    case 'PAYMENT_REQUIRED':  return { kind: 'payg-balance-due', retryHint: 'update-card' };
    case 'PLAN_QUOTA_TOO_SMALL':
    case 'CHANGE_IN_PROGRESS':
    case 'SAME_PLAN':
    case 'NO_CURRENT_SUBSCRIPTION':
    case 'PLAN_DISABLED':
      return { kind: 'user-error', code: body.error.code, message: body.error.message };
    default:
      return { kind: 'unknown', status: res.status, body };
  }
}
```

**UX templates (recommended) —** show **gross**, not just net.

Fixed↔fixed upgrade:
```
Current plan credit       -$ 6.77
New plan (21 days)        +$10.16
                         --------
Charged to your card       $ 3.39
```

Downgrade refund (`netCents < 0`):
```
Plan downgrade refund     -$33.04
Refunded to original card  $33.04
```

Even swap (`netCents === 0`):
```
No charge — plans are the same price for the remaining period.
```

PAYG→fixed (`note === "payg-to-fixed"`):
```
This month's storage usage   $ 0.02   (charged to your card)
New plan (10 days, prorated) $ 3.22   (charged to your card)
                              ----
Total today                  $ 3.24
```

#### Frontend integration guide

A complete walkthrough of how the dashboard should consume `/change-plan`. Skip if your client already implements it; required reading otherwise.

**Decision tree:**
```
POST /change-plan
       │
       ├─ 4xx/5xx → switch on body.error.code (see "Error UX" below)
       │
       └─ 200 ────┬─ activated: true  → immediate-activation UX
                  │
                  └─ activated: false ─┬─ redirectUrl              → redirect to Stripe Checkout
                                       └─ setupIntentClientSecret  → Stripe.js confirmSetup flow
```

##### Immediate-activation UX (`activated: true`)

The new plan is already active. Money has moved (or didn't need to). **Dispatch on `proration.note` for the success modal template.** Show gross numbers, not just net — users want to see "credit, charge, total".

**`fixed-to-fixed` upgrade** (`netCents > 0`):
```
✓ Plan changed
You're now on 1 TB / 3 Months.

  Current plan credit         −$ 6.77
  New plan (21 days)          +$10.16
  ──────────────────────────────────
  Charged to your card          $ 3.39
```

**`fixed-to-fixed` downgrade** (`netCents < 0`):
```
✓ Plan changed
You're now on 100 GB Monthly.

  Plan downgrade refund        −$33.04
  Refunded to original card     $33.04

  (Refunds typically take 5–10 business days.)
```

**`fixed-to-fixed` even swap** (`netCents === 0`):
```
✓ Plan changed
No charge — plans are the same price for the remaining period.
```

**`payg-to-fixed`** — the backend settled the PAYG meter AND charged a prorated slice. Two distinct settlements:
```
✓ Plan changed
You're now on 1 TB / 3 Months.

  This month's storage usage   $ 0.02   (charged to your card)
  New plan (7 days, prorated)  $ 1.93   (charged to your card)
  ──────────────────────────────────
  Total today                  $ 1.95
```
The PAYG settlement line is the `PAYG_PERIOD` invoice on `GET /dashboard/invoices`; the proration charge line is `proration.chargeCents`. If you don't want to split, just show `proration.chargeCents` as "Charged for new plan (prorated)".

**`fixed-to-payg`** (refund issued):
```
✓ Plan changed
You're now on Pay As You Go.

  Refund for unused 1 TB plan   −$36.40
  Refunded to original card      $36.40

  Pay As You Go bills monthly based on storage used.
  Your saved card will be charged on the 1st of each month.

  (Refunds typically take 5–10 business days.)
```

**`payg-to-payg`** (tier change):
```
✓ Plan changed
You're now on Pay As You Go (Pro tier).
This month's usage so far has been charged.
```

##### After-checkout UX (`activated: false`)

**`redirectUrl` set** — Stripe Checkout for the proration delta (`netCents > 0`, no card on file, new plan is fixed):
```ts
if (body.redirectUrl) {
  // Optional: brief "Redirecting to Stripe…" toast
  window.location.href = body.redirectUrl;
}
```
After payment, Stripe redirects to `successUrl`. On return, refresh `GET /subscriptions/me` to confirm activation. **Tip:** stash the original `change-plan` response body in `sessionStorage` BEFORE the redirect so the success page can render the proration breakdown — `/me` alone won't tell you what was charged.

**`setupIntentClientSecret` set** — Stripe.js setup flow (new plan is PAYG, no card on file):
```ts
if (body.setupIntentClientSecret) {
  const { error, setupIntent } = await stripe.confirmSetup({
    clientSecret: body.setupIntentClientSecret,
    elements,
    confirmParams: { return_url: successUrl },
  });
  if (error) {
    // User-facing: "Couldn't save card: <error.message>". User can retry.
    return;
  }
  // setupIntent.status === 'succeeded' → backend will activate via setup_intent.succeeded webhook
  // Poll GET /subscriptions/me every 2-3s until the new PAYG sub is active.
}
```

Copy while waiting for webhook activation:
```
⏳ Saving your card and activating Pay As You Go…
```

##### Error UX

**Always switch on `body.error.code`, never on `message`.** Codes are stable; messages may evolve.

| code | HTTP | Modal/toast copy | CTA | Recoverable? |
|---|---|---|---|---|
| `PAYMENT_DECLINED` | 409 | "Your card was declined (`<stripeDeclineReason>`). Your current plan is unchanged." | "Update card" → Stripe.js update-card modal or Customer Portal | Yes — update card + retry |
| `PAYMENT_REQUIRED` | 402 | "You have an outstanding Pay As You Go balance from this month. Settle it before changing plans." | "Update card" → same as above | Yes |
| `REFUND_FAILED` | 500 | "We couldn't process your refund. Our team has been notified — we'll be in touch shortly." | "Contact support" → support link/mailto | Operator action required |
| `CHANGE_IN_PROGRESS` | 409 | "A plan change is already in progress. Try again in a few minutes." | "Refresh" | Auto-clears after 24h |
| `PLAN_QUOTA_TOO_SMALL` | 409 | "You're using more storage than the new plan allows. Free up space first or pick a larger plan." | "Manage files" | Yes — delete files |
| `SAME_PLAN` | 409 | "You're already on this plan." | dismiss | n/a |
| `PLAN_DISABLED` | 409 | "This plan is no longer available." | dismiss | No |
| `NO_CURRENT_SUBSCRIPTION` | 404 | Shouldn't happen via the change-plan UI; redirect to `/subscription` | — | n/a |
| `STRIPE_NOT_CONFIGURED` | 503 | "Service is temporarily unavailable." | dismiss + Sentry alert | ops bug |
| `VALIDATION` / `INTERNAL` | 400 / 500 | "Something went wrong. Please try again." | dismiss + Sentry | maybe |

**`PAYMENT_DECLINED` deserves the most thought.** The user CAN recover from this themselves — make it obvious:
```
⚠ Your card was declined
   Your card was declined (insufficient_funds). Your current plan is
   unchanged.

   To upgrade, update your payment method and try again.

       [ Update card ]   [ Cancel ]
```
"Update card" can either open a Stripe Elements/Payment Element modal to collect a new card and call your update-PM endpoint, OR redirect to the Stripe Customer Portal. Either works.

**Don't auto-retry on `PAYMENT_DECLINED`.** The user has to update their card first; auto-retry burns through Stripe's decline counter on a card that's already failing.

**`CHANGE_IN_PROGRESS` after a decline** — after `PAYMENT_DECLINED`, the orphaned `pending` sub stays in DB for 24h before `expireStalePendingSubsCron` reaps it. During that window, a retry returns `CHANGE_IN_PROGRESS`. The right UX is: treat it as "your previous change is still being processed, please try again in a few minutes" — not as a hard error.

##### Loading / intermediate states

```
[Switch button] ─clicked──→
                            ┌─ Show "Computing proration…" spinner
                            │
                            └─ POST /change-plan returns ─┬─ activated:true   → success modal (~1.5s display)
                                                          ├─ redirectUrl       → "Redirecting to Stripe…" then window.location
                                                          ├─ setupIntentClient → swap spinner for Stripe Element
                                                          └─ error             → error modal
```
Recommended spinner copy: `"Switching plans…"` or `"Computing proration and settling the difference"`.

##### Suggested dispatch helper (TypeScript)

```ts
type ChangePlanResult =
  | { kind: 'done'; proration: Proration }
  | { kind: 'redirect-checkout'; url: string }
  | { kind: 'collect-card'; clientSecret: string }
  | { kind: 'declined'; reason: string; retryHint: 'update-card' }
  | { kind: 'refund-failed'; retryHint: 'contact-support' }
  | { kind: 'payg-balance-due'; retryHint: 'update-card' }
  | { kind: 'user-error'; code: string; message: string }
  | { kind: 'service-error'; message: string };

async function changePlan(newPlanId: string): Promise<ChangePlanResult> {
  const res = await api.post('/subscriptions/change-plan', {
    newPlanId, successUrl, cancelUrl
  });
  const body = res.body;

  if (res.ok) {
    if (body.activated)               return { kind: 'done', proration: body.proration };
    if (body.redirectUrl)             return { kind: 'redirect-checkout', url: body.redirectUrl };
    if (body.setupIntentClientSecret) return { kind: 'collect-card', clientSecret: body.setupIntentClientSecret };
  }

  switch (body.error?.code) {
    case 'PAYMENT_DECLINED':  return { kind: 'declined', reason: body.error.stripeDeclineReason, retryHint: 'update-card' };
    case 'REFUND_FAILED':     return { kind: 'refund-failed', retryHint: 'contact-support' };
    case 'PAYMENT_REQUIRED':  return { kind: 'payg-balance-due', retryHint: 'update-card' };
    case 'CHANGE_IN_PROGRESS':
    case 'PLAN_QUOTA_TOO_SMALL':
    case 'SAME_PLAN':
    case 'NO_CURRENT_SUBSCRIPTION':
    case 'PLAN_DISABLED':
      return { kind: 'user-error', code: body.error.code, message: body.error.message };
    default:
      return { kind: 'service-error', message: body.error?.message ?? 'Unknown error' };
  }
}
```

Rendering layer:
```tsx
function ChangePlanResultModal({ result }: { result: ChangePlanResult }) {
  switch (result.kind) {
    case 'done':              return <ProrationSuccessModal proration={result.proration} />;
    case 'redirect-checkout': /* effect: window.location = result.url */ return <RedirectingSpinner />;
    case 'collect-card':      return <StripePaymentElementModal clientSecret={result.clientSecret} />;
    case 'declined':          return <CardDeclinedModal reason={result.reason} />;
    case 'refund-failed':     return <RefundFailedModal />;
    case 'payg-balance-due':  return <PaygBalanceDueModal />;
    case 'user-error':        return <UserErrorModal code={result.code} message={result.message} />;
    case 'service-error':     return <ServiceErrorModal />;
  }
}
```

##### Rules of thumb

1. **Always switch on `code`, never on `message`.** Messages change.
2. **Show gross numbers, not just net.** Users trust "credit, charge, total" more than a single net figure.
3. **For refunds, always mention "5–10 business days".** Users panic when they don't see the refund on their card immediately.
4. **`activatesAt` is always `null` now.** Don't read it. Use `activated` / `activationMode` instead.
5. **Don't auto-retry on `PAYMENT_DECLINED`.** User has to update their card first.
6. **Persist the proration response across Stripe Checkout redirect.** Stash it in `sessionStorage` before `window.location.href = redirectUrl` — the success page needs it to render the breakdown.
7. **A `change-plan` call may have side effects even if it returns 4xx.** A `PAYMENT_DECLINED` 409 still inserts a `FAILED` `PRORATION_CHARGE` invoice row + leaves a `pending` sub for 24h. The user's plan is unchanged, but the audit trail exists.

### `POST /api/v1/third-party/subscriptions/cancel` 🔒

Cancels the active subscription. Fixed plans keep API access until `period_end` (grace); PAYG plans are revoked immediately and the saved Stripe payment method is detached.

```jsonc
// 200
{
  "success": true,
  "message": "Subscription cancelled. Access continues until 2026-08-11T...",
  "billingModel": "fixed" | "pay_as_you_go",
  "effectiveUntil": "2026-08-11T07:38:47Z" | null  // ISO for fixed, null for PAYG
}

// 404 — no active sub
{ "success": false, "message": "No active subscription found" }
```

**Errors:** `500 INTERNAL`.

### `POST /api/v1/third-party/subscriptions/scheduled-change/cancel` 🔒

Aborts a queued downgrade. Marks the `scheduled` row `expired`. **Does not** revive the prior cancelled-in-grace sub — that grace continues as before.

> **🆕 proration:** The only path that still creates a `scheduled` row during a plan change is fixed→PAYG via SetupIntent when the activator classifies it as a downgrade. Most modern downgrades are immediate refunds and never reach `scheduled` — so this endpoint will most often return 404 in production.

```jsonc
// 200
{ "success": true, "cancelledScheduledId": "<uuid>" }
```

**Errors:**
- `404 NO_SCHEDULED_CHANGE` — nothing to cancel.
- `409 ALREADY_ACTIVATED` — the `activateScheduledSubsCron` raced and already promoted the row to `active`. Refresh and use `/cancel` or `/change-plan` instead.
- `500 INTERNAL`.

---

## API keys

Required gates: JWT + ZKP setup complete + a subscription that still grants access. The middleware uses `findEffectiveSubscriptionByProfile`, so a **cancelled-in-grace fixed plan** also satisfies the gate — developers keep full key management (list / create / revoke / regenerate) until `period_end`.

### `POST /api/v1/third-party/api-keys` 🔒

```jsonc
// request
{ "name": "Production server" }

// 201
{
  "id": "<uuid>",
  "name": "Production server",
  "prefix": "tpk_a1b2c3",
  "secret": "tpk_a1b2c3...full_secret...",   // shown ONCE
  "status": "active",
  "createdAt": "...",
  "warning": "Store this secret now. It will not be shown again."
}
```

### `GET /api/v1/third-party/api-keys` 🔒

```jsonc
// 200
{
  "keys": [
    { "id": "...", "name": "...", "prefix": "tpk_a1b2c3",
      "status": "active", "lastUsedAt": "...", "createdAt": "...", "revokedAt": null }
  ]
}
```

### `DELETE /api/v1/third-party/api-keys/:id` 🔒

Soft-revoke. Returns `{ "success": true }`. `404 NOT_FOUND` if the key doesn't belong to the caller or is already revoked.

### `POST /api/v1/third-party/api-keys/:id/regenerate` 🔒

Rotates the secret. Returns the same shape as `POST /api-keys` — including the new plaintext secret shown once.

---

## Files

All file routes are mounted at `/api/v1/third-party/files/*` on the **gateway**, which:
1. Validates the `Authorization: ApiKey tpk_<secret>` header (cached 30 s after a `/internal/keys/validate` lookup against third-party-service).
2. Enforces per-API-key rate limits (see [Rate limits](#rate-limits)).
3. Strip-then-injects `X-Third-Party-Id`, `X-Third-Party-Wallet`, `X-Third-Party-Subscription-Id`, `X-Third-Party-Plan-Code`, `X-Third-Party-Max-File-Size` headers (the storage-service trusts these because the gateway adds them after validation).
4. Proxies to **storage-service** (port 3008).

**`fileId` format**: a 0x-prefixed 32-byte hex string (`/^0x[0-9a-fA-F]{64}$/`) — the ZKP file identifier, **not** a UUID. Returned by upload, passed to download/get/delete.

**Gateway-level auth errors** (before reaching storage-service):
- `401 API_KEY_REQUIRED` — `Authorization` header missing.
- `401 API_KEY_INVALID` — wrong scheme (not `ApiKey`), missing `tpk_` prefix, or `/internal/keys/validate` returned 401 (revoked/unknown).
- `403 PLAN_MISSING` — key validated but the subscription has no plan attached (rare data anomaly).
- `403 ZKP_SETUP_REQUIRED` — propagated from `/internal/keys/validate`; developer hasn't completed `/auth/setup`.
- `403 ACTIVE_SUBSCRIPTION_REQUIRED` — propagated from `/internal/keys/validate`; no effective sub.
- `429 RATE_LIMIT_EXCEEDED_THIRD_PARTY` — see [Rate limits](#rate-limits).
- `503 AUTH_SERVICE_UNAVAILABLE` — the gateway couldn't reach third-party-service.

### `POST /api/v1/third-party/files/upload`

Multipart upload, single `file` field. Pipeline: SHA-256 the plaintext → derive AES-GCM key from `(eciesPriv, fileId)` → encrypt to disk → pin ciphertext to IPFS → register file on shared ZKClaimServiceV4 + issue ZKP credential + insert leaf → (optional) submit `uploadFileBatch` UserOp on third-party Diamond → write `third_party_storage.files` row → notify usage tracker.

```bash
curl -X POST https://<gateway>/api/v1/third-party/files/upload \
  -H "Authorization: ApiKey tpk_..." \
  -F "file=@./photo.jpg"
```

```jsonc
// 201 Created
{
  "id":         "<uuid>",                    // DB row primary key
  "fileId":     "0x<64-hex>",                // ZKP file identifier — use this for download/get/delete
  "name":       "photo.jpg",
  "size":       524288,                       // plaintext bytes, number
  "encryptedSize": 524320,                   // ciphertext bytes, number
  "type":       "image/jpeg",
  "ipfsCid":    "bafy...",
  "leafIndex":  12,
  "createdAt":  "2026-05-11T...",
  "claim": {                                 // return-once — store this to drive future downloads
    "fileId":          "0x<64-hex>",
    "commitment":      "0x...",
    "leafIndex":       12,
    "encryptedSecret": "0x...",
    "issuedAt":        "2026-05-11T..."
  }
}
```

**Error responses (all use `{ error: { code, message, ...detail } }` shape):**
| Status | Code | When |
|--------|------|------|
| `400` | `VALIDATION` | Multipart parse error — no `file` field |
| `401` | `AUTH_REQUIRED` | No `X-Third-Party-*` headers (direct hit bypassing gateway) |
| `403` | `QUOTA_EXCEEDED` | Fixed-plan `bytes_used + sizeBytes > quota_bytes`. Body includes the quota-check details. |
| `403` | `FILE_TOO_LARGE` | Body's `fileBytes > plan.maxFileSizeBytes` (also enforced as 413 below for the larger pre-quota check). |
| `403` | `ZKP_KEYS_MISSING` | Developer hasn't completed `/auth/setup` — ECIES keys absent. |
| `413` | `FILE_TOO_LARGE` | File exceeds the plan's `maxFileSizeBytes` (pre-stream gate). Body: `{ error: { code, message, maxFileSizeBytes: "..." } }`. The gateway-side multer also enforces a 5 GiB global hard cap. |
| `429` | `RATE_LIMIT_EXCEEDED_THIRD_PARTY` | See [Rate limits](#rate-limits). |
| `500` | `HASH_FAILED` | SHA-256 of the plaintext failed. |
| `500` | `ENCRYPTION_FAILED` | AES-GCM stream encryption failed. |
| `500` | `ZKP_REGISTER_FAILED` | `createFile` on ZKClaimServiceV4 reverted or timed out. Body includes `details`. |
| `500` | `ZKP_ISSUANCE_FAILED` | `issueCredentialsBatch` / `insertLeavesOnChain` failed. Body includes `details`. |
| `500` | `PERSIST_FAILED` | DB row insert failed after a successful on-chain write (operator must reconcile). |
| `502` | `IPFS_FAILED` | IPFS pin failed. |
| `503` | `QUOTA_SERVICE_UNAVAILABLE` | third-party-service `/internal/quota/check` unreachable. |
| `503` | `ZKP_INFRA_UNAVAILABLE` | `ZKP_MIDDLEWARE_URL`, `ZKP_API_KEY`, or `ZKP_SMART_ACCOUNT_ADDRESS` missing on the server. |

### `GET /api/v1/third-party/files`

Lists every non-deleted file owned by the authenticated developer, ordered by `name ASC`. No pagination today.

```jsonc
// 200 OK — note the storage-service legacy envelope
{
  "success": true,
  "data": [
    {
      "id":        "<uuid>",
      "fileId":    "0x<64-hex>",
      "fileHash":  "0x<64-hex>" | null,    // SHA-256 of plaintext
      "name":      "photo.jpg",
      "size":      "524288",                // bigint as string
      "type":      "image/jpeg",
      "ipfsCid":   "bafy..." | null,
      "createdAt": "2026-05-11T...",
      "updatedAt": "2026-05-11T..."
    }
  ]
}
```

**Errors:** `{ success: false, error: "..." }` envelope.
| Status | Body | When |
|--------|------|------|
| `401` | `{ success: false, error: 'Third-party context missing' }` | Missing `X-Third-Party-*` headers |
| `500` | Zod-formatted | Internal — handled by `handleZodError` |

### `GET /api/v1/third-party/files/:fileId`

Single-file metadata. Cross-checks the DB row against the on-chain `FileStorageFacet` before returning (`THIRD_PARTY_DIAMOND_ADDRESS` is currently unset, so this gate is presently a pass-through; once the Diamond ships, mismatches return `409 ON_CHAIN_MISMATCH`).

```jsonc
// 200 OK
{ "success": true, "data": { ... same shape as list rows ... } }
```

| Status | Body | When |
|--------|------|------|
| `400` | Zod error envelope | `fileId` doesn't match `0x` + 64 hex |
| `401` | `{ success: false, error: 'Third-party context missing' }` | Missing identity headers |
| `404` | `{ success: false, error: 'File not found' }` | No row, or row belongs to a different developer |
| `409` | `{ success: false, error: '...', code: 'ON_CHAIN_MISMATCH', detail: '...' }` | DB row diverges from `FileStorageFacet.getFile` |

### `POST /api/v1/third-party/files/:fileId/download`

Triggers a ZKP proof against the shared `ZKClaimServiceV4`, decrypts the ciphertext, and re-uploads the plaintext as a fresh IPFS object. The returned `decryptedCid` is the resolvable plaintext CID.

**Optional body** — drives the proof off a developer-held claim instead of the stored one (the "upload returns a claim → download with that claim" pattern):

```jsonc
{
  "claim": {
    "fileId":          "0x<64-hex>",   // must match URL :fileId if provided
    "commitment":      "0x...",
    "leafIndex":       12,
    "encryptedSecret": "0x..."
  }
}
```

```jsonc
// 200 OK
{
  "fileId":       "0x<64-hex>",
  "name":         "photo.jpg",
  "type":         "image/jpeg",
  "size":         "524288",                  // bigint as string (matches DB row)
  "decryptedCid": "bafy...",                  // resolvable plaintext CID
  "encryptedCid": "bafy...",                  // original ciphertext CID
  "claim": {
    "fileId":          "0x<64-hex>",
    "commitment":      "0x...",
    "leafIndex":       12,
    "encryptedSecret": "0x...",
    "issuedAt":        "2026-05-11T..." | null,
    "source":          "body" | "db"
  }
}
```

**Errors (use `{ error: { code, message, ...detail } }` shape):**
| Status | Code | When |
|--------|------|------|
| `400` | `VALIDATION` | `fileId` URL param fails the 0x+64-hex regex |
| `400` | `CLAIM_INVALID` | Body's `claim` exists but is missing `commitment` / `leafIndex` / `encryptedSecret` |
| `400` | `CLAIM_FILE_MISMATCH` | Body's `claim.fileId` differs from URL `:fileId` |
| `401` | `AUTH_REQUIRED` | Missing identity headers |
| `403` | `ZKP_KEYS_MISSING` | ECIES private key missing for this developer |
| `403` | `ZKP_PROOF_FAILED` | ZKP proof generation reverted, or `executeRequest` UserOp failed. Body includes `details`. |
| `404` | `NOT_FOUND` | File row missing or owned by someone else |
| `404` | `CLAIM_MISSING` | No body claim AND no stored ZKP claim for this file |
| `409` | `NO_CID` | File row has `ipfs_cid = NULL` (upload didn't finish IPFS step) |
| `409` | `CLAIM_KEY_TYPE_MISMATCH` | Stored claim's `encryption_key_type` ≠ `'user'` (third-party flow only supports user-key claims) |
| `409` | `ON_CHAIN_MISMATCH` | DB row diverges from FileStorageFacet (today a stub) |
| `429` | `RATE_LIMIT_EXCEEDED_THIRD_PARTY` | Per-key download or burst limit |
| `502` | `IPFS_DECRYPT_FAILED` | IPFS fetch or AES decrypt failed. Body includes `details`. |

### `DELETE /api/v1/third-party/files/:fileId`

Soft-deletes the DB row (sets `deleted_at = NOW()`), decrements `subscription.bytes_used`, and best-effort IPFS unpin. The on-chain commitment on `ZKClaimServiceV4` is **immutable**; this delete makes the file invisible to subsequent GETs/downloads.

```jsonc
// 200 OK — storage-service envelope
{
  "success": true,
  "data": {
    "fileId":             "0x<64-hex>",
    "deletedAt":          "2026-05-11T...",
    "ipfsUnpinAttempted": true
  }
}
```

| Status | Body | When |
|--------|------|------|
| `400` | Zod error | Invalid `fileId` format |
| `401` | `{ success: false, error: 'Third-party context missing' }` | Missing identity headers |
| `404` | `{ success: false, error: 'File not found' }` | Missing/already-deleted (idempotent) |

---

## Dashboard reads

Read-only convenience endpoints used by the dashboard SPA. JWT-only (no ZKP-setup or active-sub gates), so the dashboard can render the shell while onboarding is incomplete.

### `GET /api/v1/third-party/dashboard/overview` 🔒

```jsonc
// 200
{
  "subscription": {                            // null when none
    "id": "<uuid>", "status": "active",
    "periodStart": "...", "periodEnd": "...",
    "quotaBytes": "1073741824", "bytesUsed": "12345",
    "plan": { "id": "...", "code": "100gb_1m", ... }
  },
  "apiKeys": { "active": 2, "total": 3 }
}
```

### `GET /api/v1/third-party/dashboard/usage` 🔒

Daily byte-stored snapshots for the current billing period.

```jsonc
// 200
{
  "periodStart": "2026-05-11T...",
  "periodEnd":   "2026-08-11T...",
  "usage": [
    { "date": "2026-05-11", "bytesStoredEod": "0" },
    { "date": "2026-05-12", "bytesStoredEod": "524288" }
  ]
}
```

### `GET /api/v1/third-party/dashboard/keys` 🔒

Alias of `GET /api-keys` (returns the same list shape).

### `GET /api/v1/third-party/dashboard/invoices` 🔒 — **🆕 proration**

> **Type and status enum widened.** Previous doc listed `type: "ONETIME" | "SUBSCRIPTION"` and `status: "PAID" | "FAILED" | "REFUNDED"`. The runtime now writes additional `type` values (PAYG metered period invoices + the two proration row types) and `REFUNDED` is never actually written. Recommended frontend handling: switch on `type`, treat unknown values as `"OTHER"`, sort by `createdAt` desc.

```jsonc
// 200
{
  "invoices": [
    {
      "id":          "<invoice_id>",       // e.g. "tpi_9616d8573ac11635"
      "amount":      9.99,                  // signed; negative for PRORATION_REFUND rows
      "currency":    "USD",
      "type":        "ONETIME"
                   | "PAYG_PERIOD"          // monthly PAYG metered invoice
                   | "PRORATION_CHARGE"     // delta charge during plan-change upgrade
                   | "PRORATION_REFUND",    // refund during plan-change downgrade
      "status":      "PENDING" | "PAID" | "FAILED",
      "planCode":    "100gb_1m" | null,     // null for proration rows
      "periodStart": "..." | null,
      "periodEnd":   "..." | null,
      "gbMonths":    "50.000000" | null,    // populated only for PAYG_PERIOD invoices
      "createdAt":   "..."
    }
  ]
}
```

**Notes:**
- `PRORATION_REFUND` rows always have a **negative** `amount`. UI should render with a minus sign and a "Refund" badge.
- `PRORATION_CHARGE` rows have a positive `amount`. They're charged against the original Stripe payment intent on the OLD subscription's chain — the dashboard doesn't need to expose that linkage, but `id` is unique and matches a row in `third_party.invoices`.
- The endpoint formerly documented `"REFUNDED"` in the status union has been removed; no code path writes that value. If you're conditionally branching on it today, you can drop that branch.

---

## Stripe webhook

`POST /webhooks/third-party/stripe` — gateway proxies straight through; signature is verified against `THIRD_PARTY_STRIPE_WEBHOOK_SECRET` inside third-party-service. **Idempotency** is enforced via `third_party.stripe_webhook_events` (the same `event.id` is processed at most once). Service always returns 200 to Stripe even on internal handler errors so retries don't pile up.

Events handled (7):

| Event | Effect |
|-------|--------|
| `checkout.session.completed` | Fixed-plan activation OR proration delta-charge completion. Reserve `invoiceNo` → submit on-chain `activatePackage` UserOp → flip to `active` (or `scheduled` if downgrade with grace remaining). Write PAID invoice row. For proration-driven Checkouts (`metadata.kind = 'proration'`), also cancels the old sub via `expireSubscriptionAsSupersededByPlanChange` so the old row's `period_end` is truncated to NOW. |
| `checkout.session.expired` | Abandoned Checkout Session. Flip the `pending` row to `expired`. No-op if the row has already advanced. |
| `setup_intent.succeeded` | PAYG card-on-file activation. Submit `activatePackage` UserOp → flip to `active`. **🆕 proration:** when the SetupIntent was created by a plan-change orchestrator (`replaces_subscription_id` set), also cancels the old sub via `expireSubscriptionAsSupersededByPlanChange`. No invoice (billed monthly via metered cron). |
| `invoice.paid` | Roll the period for a renewing fixed sub; mark invoice PAID. |
| `invoice.payment_failed` | **🆕 proration semantic change.** Default behaviour unchanged: mark invoice FAILED + sub `past_due`. **Exception:** when the failing invoice is a `PRORATION_CHARGE`, the sub is NOT flipped to `past_due` — the developer remains on their (still-active) original plan. Without this carve-out a failed delta charge would lock the developer out of API calls even though they hadn't actually fallen behind on their current plan. |
| **🆕** `charge.refunded` | Reconciles against the `PRORATION_REFUND` row inserted at refund-create time. If no matching row exists (operator-initiated refund through Stripe Dashboard), logs a warning and acks 200. |
| `customer.subscription.deleted` | Stripe-initiated sub deletion → flip to `expired`. |

All other event types are 200-acked with a debug log.

---

## Internal endpoints (service-to-service)

Mounted at `http://third-party-service:3015/internal/*` — **never** proxied by the gateway. Caller must send the shared `x-internal-service-token` header. Used by `api-gateway` (apiKeyMiddleware) and `storage-service`.

### `POST /internal/keys/validate`

```jsonc
// request
{ "secret": "tpk_..." }

// 200 — key is active, ZKP setup done, effective sub exists
{
  "profileId": "<uuid>",
  "walletAddress": "0x...",
  "keyId": "<uuid>",
  "subscriptionId": "<uuid>",
  "plan": {
    "id": "...", "code": "100gb_1m", "billingModel": "fixed",
    "quotaBytes": 107374182400,
    "rateLimitUploadsPerMin": 60,
    "rateLimitDownloadsPerMin": 120,
    "maxFileSizeBytes": 1073741824
  }
}

// 400 VALIDATION                              — no secret
// 401 API_KEY_INVALID                          — unknown / revoked
// 403 ZKP_SETUP_REQUIRED                       — key valid but profile incomplete
// 403 ACTIVE_SUBSCRIPTION_REQUIRED             — key valid but no effective sub
```

### `GET /internal/quota/check?subscriptionId=…&fileBytes=…`

Pre-flight quota check. PAYG plans always pass under the per-plan file-size cap.

```jsonc
// 200 — fits
{ "allowed": true, "remainingBytes": "999476461568" }    // or null for PAYG

// 200 — too big
{ "allowed": false, "reason": "FILE_TOO_LARGE",  "maxFileSizeBytes": 1073741824 }
{ "allowed": false, "reason": "QUOTA_EXCEEDED", "remainingBytes": "1024" }
```

### `POST /internal/usage/file-uploaded`

```jsonc
// request
{ "subscriptionId": "<uuid>", "sizeBytes": 524288, "fileId": "<uuid>" }

// 200
{ "success": true }
```

Increments `bytes_used` for fixed plans. PAYG accrual happens via the daily snapshot cron, so PAYG is a no-op here.

### `POST /internal/usage/file-deleted`

Symmetric to upload — decrements `bytes_used`, floored at 0 via `GREATEST()` to absorb races with the snapshot cron.

```jsonc
{ "success": true }
```

---

## Error format

The third-party-service and the storage-service file-write endpoints (`upload`, `download`) use one shape:

```jsonc
{
  "error": {
    "code":                "MACHINE_READABLE_CODE",
    "message":             "Human-readable description",
    "effectiveUntil":      "2026-08-11T...",    // only on certain 409s (IN_GRACE)
    "maxFileSizeBytes":    "1073741824",         // only on 413 FILE_TOO_LARGE
    "retryAfter":          42,                    // only on 429 RATE_LIMIT_EXCEEDED_THIRD_PARTY
    "remainingBytes":      "1024",                // only on QUOTA_EXCEEDED
    "details":             "<inner error>",       // only on 5xx pipeline failures with upstream errors
    "retryHint":           "update-card | retry-now | contact-support",   // 🆕 proration errors
    "stripeDeclineReason": "insufficient_funds | card_declined | ..."     // 🆕 PAYMENT_DECLINED only
  }
}
```

The storage-service file **read/delete** endpoints (`GET /files`, `GET /files/:fileId`, `DELETE /files/:fileId`) use a legacy envelope:

```jsonc
// success
{ "success": true, "data": { ... } }

// error
{ "success": false, "error": "Human message", "code": "OPTIONAL_CODE", "detail": "..." }
```

### Common codes

Codes are listed alphabetically. The "Typical status" is the HTTP code most commonly paired with this `code` in the current codebase — a few codes appear on more than one status (noted in **Where**).

| Code | Status | Where |
|------|--------|-------|
| `ACTIVE_SUBSCRIPTION_REQUIRED` | 403 | `/internal/keys/validate` AND `requireActiveSubscription` middleware on `/api-keys/*`. Means: no subscription that still grants access (neither `active` nor cancelled-in-grace-fixed). Propagated by the gateway to file routes. |
| `ALREADY_ACTIVATED` | 409 | `/subscriptions/scheduled-change/cancel` — the activate cron raced and promoted the row to `active` first |
| `API_KEY_INVALID` | 401 | Gateway `apiKeyMiddleware` — wrong scheme, missing `tpk_` prefix, or `/internal/keys/validate` said key is unknown/revoked |
| `API_KEY_REQUIRED` | 401 | Gateway — missing `Authorization` header on a file route |
| `AUTH_INVALID` | 401 | `/auth/verify` — challenge mismatch or signature invalid (legacy EIP-712 path) |
| `AUTH_NOT_CONFIGURED` | 503 | `/registry/prepare` — `REGISTRY_AUTHORIZER_PRIVATE_KEY` not set on the server |
| `AUTH_REQUIRED` | 401 | JWT routes — missing/expired JWT. Also storage-service file routes when `X-Third-Party-*` headers are absent |
| `AUTH_SERVICE_UNAVAILABLE` | 503 | Gateway couldn't reach third-party-service for `/internal/keys/validate` |
| `CHALLENGE_INVALID` | 401 | `/auth/setup`, `/auth/social/verify` — nonce missing, expired, or already consumed |
| `CHANGE_IN_PROGRESS` | 409 | `/change-plan` — another `pending`/`scheduled` row exists for this profile within the past 24 h |
| `CLAIM_FILE_MISMATCH` | 400 | Download — body's `claim.fileId` differs from URL `:fileId` |
| `CLAIM_INVALID` | 400 | Download — body's `claim` is missing `commitment`/`leafIndex`/`encryptedSecret` |
| `CLAIM_KEY_TYPE_MISMATCH` | 409 | Download — stored claim's `encryption_key_type` ≠ `'user'` |
| `CLAIM_MISSING` | 404 | Download — no body claim AND no stored ZKP claim for the file |
| `CONFLICT` | 409 | `/subscriptions` — overlapping subscription or plan disabled. Also admin `/plans` — duplicate `code` |
| `ENCRYPTION_FAILED` | 500 | Upload — AES-GCM stream encryption failed |
| `FILE_TOO_LARGE` | 413 | Upload — file exceeds `plan.maxFileSizeBytes`. Body carries `maxFileSizeBytes`. Also raised at gateway as a generic 413 for the 5 GiB hard cap. |
| `HASH_FAILED` | 500 | Upload — SHA-256 of the plaintext failed |
| `IN_GRACE` | 409 | `POST /subscriptions` — current fixed plan still in grace. Body carries `effectiveUntil`. Use `/change-plan` instead. |
| `INTERNAL` | 500 | Unhandled exception in any controller |
| `IPFS_DECRYPT_FAILED` | 502 | Download — IPFS fetch or AES decrypt failed. Body carries `details`. |
| `IPFS_FAILED` | 502 | Upload — IPFS pin failed |
| `NO_CID` | 409 | Download — file row exists but `ipfs_cid = NULL` (upload didn't finish IPFS step) |
| `NO_CURRENT_SUBSCRIPTION` | 404 | `/change-plan` — no effective sub to change from. Use `POST /subscriptions` instead. |
| `NO_SCHEDULED_CHANGE` | 404 | `/scheduled-change/cancel` — no queued scheduled row |
| `NOT_FOUND` | 404 | Subscription / plan / profile / file / scheduled change missing |
| `ON_CHAIN_MISMATCH` | 409 | `GET /files/:fileId` or download — DB row diverges from `FileStorageFacet` |
| **🆕** `PAYMENT_DECLINED` | 409 | `/change-plan` — off-session card charge for the proration delta declined by Stripe. Body carries `retryHint: "update-card"` and `stripeDeclineReason`. Developer stays on current plan. |
| **🆕** `PAYMENT_REQUIRED` | 402 | `/change-plan` — PAYG meter settlement charge declined while attempting a plan change. Developer's PAYG sub is now `past_due`. Body carries `retryHint: "update-card"`. |
| `PERSIST_FAILED` | 500 | Upload — DB row insert failed after a successful on-chain write. Operator must reconcile. |
| `PLAN_DISABLED` | 409 | `/change-plan` — target plan has `enabled = false` |
| `PLAN_MISSING` | 403 | Gateway — API key validated but the resolved subscription has no plan (data anomaly) |
| `PLAN_QUOTA_TOO_SMALL` | 409 | `/change-plan` — current usage exceeds the target plan's quota |
| `QUOTA_EXCEEDED` | 403 | Upload — fixed-plan `bytes_used + sizeBytes > quota_bytes`. Body carries `remainingBytes`. |
| `QUOTA_SERVICE_UNAVAILABLE` | 503 | Upload — third-party-service `/internal/quota/check` unreachable |
| `RATE_LIMIT_EXCEEDED_THIRD_PARTY` | 429 | Per-API-key upload/download/burst limit on file routes. Body carries `retryAfter`; headers carry `Retry-After`, `X-RateLimit-Reset`. |
| **🆕** `REFUND_FAILED` | 500 | `/change-plan` — `stripe.refunds.create` rejected (disputed PI, frozen card, etc.). Body carries `retryHint: "contact-support"`. Operator action required. |
| `SAME_PLAN` | 409 | `/change-plan` — already subscribed to that plan |
| `SIGNATURE_INVALID` | 401 | `/auth/setup`, `/auth/social/verify` — signature did not recover to the claimed account |
| `STRIPE_NOT_CONFIGURED` | 503 | `POST /subscriptions` AND `🆕 /change-plan` — `THIRD_PARTY_STRIPE_SECRET` missing on the server |
| `VALIDATION` | 400 | Any controller — request body / params missing or malformed |
| `ZKP_INFRA_UNAVAILABLE` | 503 | Upload — `ZKP_MIDDLEWARE_URL` / `ZKP_API_KEY` / `ZKP_SMART_ACCOUNT_ADDRESS` missing on the server |
| `ZKP_ISSUANCE_FAILED` | 500 | Upload — `issueCredentialsBatch` or `insertLeavesOnChain` failed. Body carries `details`. |
| `ZKP_KEYS_MISSING` | 403 | Upload/download — developer hasn't completed `/auth/setup`; ECIES keys absent in `auth.zkp_setup` |
| `ZKP_PROOF_FAILED` | 403 | Download — ZKP proof generation reverted, or `executeRequest` UserOp failed. Body carries `details`. |
| `ZKP_REGISTER_FAILED` | 500 | Upload — `createFile` on shared ZKClaimServiceV4 reverted/timed out. Body carries `details`. |
| `ZKP_SETUP_FAILED` | 500 | `/auth/setup` — on-chain `register()` or key derivation failed |
| `ZKP_SETUP_REQUIRED` | 403 | `/internal/keys/validate` — key valid but `zkp_setup_completed = false` |

---

## Subscription state reference

The dashboard's behaviour is driven entirely by the state in `third_party.subscriptions`. Status values and their meanings:

| Status | Created by | Terminal? | Notes |
|--------|------------|-----------|-------|
| `pending` | `POST /subscriptions` or `/change-plan` | No | Awaiting Stripe webhook. Auto-flipped to `expired` after 24 h by `checkout.session.expired` webhook + sweeper cron. |
| `scheduled` | `change-plan` downgrade path (🆕 now only via SetupIntent activator) | No | `period_start` in the future. Promoted to `active` by `activateScheduledSubsCron` when `period_start <= NOW()`. Cancellable via `/scheduled-change/cancel`. |
| `active` | Webhook (`checkout.session.completed` / `setup_intent.succeeded`) or scheduled-activate cron | No | The live subscription. |
| `cancelled` | `POST /subscriptions/cancel` or `change-plan`'s internal supersede | No (grace) | Fixed plans keep access until `period_end` (grace window). PAYG cancellations are revoked immediately. **🆕 proration:** when a sub is cancelled because it was superseded by a plan change, `period_end` is truncated to `NOW()` so the grace rule doesn't surface it as "effective" — only user-initiated cancellations preserve the grace window. |
| `past_due` | `invoice.payment_failed` webhook | No | Renewal charge failed. **🆕 proration:** failed `PRORATION_CHARGE` invoices do NOT flip the sub to `past_due` — the developer remains on their original plan. |
| `expired` | `expireCancelledSubsCron` (post-grace), `expireStalePendingSubsCron`, `checkout.session.expired`, `customer.subscription.deleted` | Yes | Terminal — no access, no further state transitions. |

### Effective-sub rules

`findEffectiveSubscriptionByProfile` (used by `/me`, `createCheckout` gate, storage-service uploads/downloads) returns:

```sql
WHERE profile_id = $1
  AND (
       status = 'active'
    OR (status = 'cancelled' AND plan.billing_model = 'fixed'
        AND period_end > NOW())          -- grace window
  )
ORDER BY
  CASE status WHEN 'active' THEN 0 ELSE 1 END,
  quota_bytes DESC NULLS FIRST,           -- PAYG (NULL) beats fixed
  created_at DESC
```

`hasInFlightChange` (used by `/change-plan` to enforce one-change-in-flight):

```sql
status IN ('pending', 'scheduled')
AND created_at > NOW() - INTERVAL '24 hours'   -- backstop for stale Checkout sessions
```

### Background crons

| Cron | Interval | Purpose |
|------|----------|---------|
| `expireCancelledSubsCron` | 1 h | `cancelled` + fixed + `period_end < NOW()` → `expired`. |
| `retryPendingActivationsCron` | 60 s | Re-submit on-chain `activatePackage` UserOp for `pending` rows whose activation reverted. Exponential backoff, max 10 attempts. |
| `activateScheduledSubsCron` | 60 s | `scheduled` + `period_start <= NOW()` → activate. |
| `reconcileBytesUsedCron` | 24 h | Recompute `bytes_used` from `third_party_storage.files` for every `active` sub. |
| `expireStalePendingSubsCron` | 1 h | `pending` + `created_at < NOW() - INTERVAL '25 hours'` → `expired`. Belt-and-suspenders for missed `checkout.session.expired` webhooks. |
| **🆕** `paygDailySnapshotCron` | 1 day | End-of-day snapshot of `bytes_stored_eod` for every active PAYG subscription, written to `third_party.usage_events`. Drives the GB-month metered billing. |
| **🆕** `paygMonthlyBillingCron` | 1 h (idempotent) | First day of each calendar month, computes average `bytes_stored_eod` over the prior month, creates a `PAYG_PERIOD` invoice in Stripe + DB. Idempotent via the `(subscription_id, period_start)` uniqueness check. |

---

## Endpoint coverage checklist

For QA / frontend cross-reference. Every endpoint in the codebase as of this revision:

| Module | Method + Path | Auth | Documented above |
|---|---|---|---|
| Social Auth | POST `/api/v1/third-party/auth/social/challenge` | public | ✓ |
| Social Auth | POST `/api/v1/third-party/auth/social/verify` | public | ✓ |
| Auth (EIP-712) | POST `/api/v1/third-party/auth/challenge` | public | ✓ |
| Auth (EIP-712) | POST `/api/v1/third-party/auth/verify` | public | ✓ |
| ZKP Setup | POST `/api/v1/third-party/auth/setup/challenge` | JWT | ✓ |
| ZKP Setup | POST `/api/v1/third-party/auth/setup` | JWT | ✓ |
| Profile | GET `/api/v1/third-party/auth/me` | JWT | ✓ |
| Registry | GET `/api/v1/third-party/registry/check-status` | public | ✓ |
| Registry | POST `/api/v1/third-party/registry/prepare` | public | ✓ |
| Plans | GET `/api/v1/third-party/plans` | public | ✓ |
| Admin Plans | GET `/api/v1/third-party/admin/plans` | JWT + admin | ✓ |
| Admin Plans | POST `/api/v1/third-party/admin/plans` | JWT + admin | ✓ |
| Admin Plans | GET `/api/v1/third-party/admin/plans/:id` | JWT + admin | ✓ |
| Admin Plans | PUT `/api/v1/third-party/admin/plans/:id` | JWT + admin | ✓ |
| Admin Plans | PUT `/api/v1/third-party/admin/plans/:id/enabled` | JWT + admin | ✓ |
| Subscriptions | POST `/api/v1/third-party/subscriptions` | JWT | ✓ |
| Subscriptions | GET `/api/v1/third-party/subscriptions/me` | JWT | ✓ |
| Subscriptions | POST `/api/v1/third-party/subscriptions/change-plan` 🆕 | JWT | ✓ |
| Subscriptions | POST `/api/v1/third-party/subscriptions/cancel` | JWT | ✓ |
| Subscriptions | POST `/api/v1/third-party/subscriptions/scheduled-change/cancel` | JWT | ✓ |
| API Keys | POST `/api/v1/third-party/api-keys` | JWT | ✓ |
| API Keys | GET `/api/v1/third-party/api-keys` | JWT | ✓ |
| API Keys | DELETE `/api/v1/third-party/api-keys/:id` | JWT | ✓ |
| API Keys | POST `/api/v1/third-party/api-keys/:id/regenerate` | JWT | ✓ |
| Dashboard | GET `/api/v1/third-party/dashboard/overview` | JWT | ✓ |
| Dashboard | GET `/api/v1/third-party/dashboard/usage` | JWT | ✓ |
| Dashboard | GET `/api/v1/third-party/dashboard/keys` | JWT | ✓ |
| Dashboard | GET `/api/v1/third-party/dashboard/invoices` 🆕 | JWT | ✓ |
| Files | POST `/api/v1/third-party/files/upload` | ApiKey | ✓ |
| Files | GET `/api/v1/third-party/files` | ApiKey | ✓ |
| Files | GET `/api/v1/third-party/files/:fileId` | ApiKey | ✓ |
| Files | POST `/api/v1/third-party/files/:fileId/download` | ApiKey | ✓ |
| Files | DELETE `/api/v1/third-party/files/:fileId` | ApiKey | ✓ |
| Webhook | POST `/webhooks/third-party/stripe` 🆕 | Stripe sig | ✓ |
| Internal (no gateway) | POST `http://third-party-service:3015/internal/keys/validate` | service-token | ✓ |
| Internal (no gateway) | GET `http://third-party-service:3015/internal/quota/check` | service-token | ✓ |
| Internal (no gateway) | POST `http://third-party-service:3015/internal/usage/file-uploaded` | service-token | ✓ |
| Internal (no gateway) | POST `http://third-party-service:3015/internal/usage/file-deleted` | service-token | ✓ |

**Total:** 37 endpoints across 11 modules. 🆕 markers indicate the proration release (May 2026).

---

*Last updated: 2026-05-25 — covers the proration release on `feature/third-party-proration` (commits `4f431f7`..`6dd8dd0`): change-plan rewrite (fixed↔fixed prorated, PAYG↔fixed calendar-month boundary, fixed→PAYG refund + chain-walked PI cap), 4 new change-plan error codes (`PAYMENT_DECLINED`, `REFUND_FAILED`, `PAYMENT_REQUIRED`, `STRIPE_NOT_CONFIGURED`), additive response fields (`proration`, `activationMode`, `activated`), widened `/dashboard/invoices` type enum, new `charge.refunded` webhook handler, `invoice.payment_failed` carve-out for proration charges, period_end truncation for superseded subs (immediate path + Checkout activator + SetupIntent activator), and the two PAYG metered-billing crons (`paygDailySnapshotCron`, `paygMonthlyBillingCron`). Verified against branch HEAD via the `test-changeplan-e2e-live.ts` E2E script (all 4 transitions green) and live dashboard testing (Tests 1-5 PASS).*
