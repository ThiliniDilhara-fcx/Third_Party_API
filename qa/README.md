# QA — Third-Party API

TypeScript + Jest + axios + fast-check suite covering 33 public-facing endpoints
across 9 modules (80 test cases). API-only — no browser tests.

## Setup

```bash
cd qa
npm install            # if the shared npm cache errors: npm install --cache /tmp/qa-npm-cache
```

## Configure

Edit `qa/.env.test`:

| Var | Meaning |
|-----|---------|
| `BASE_URL` | gateway host only (client appends `/api/v1/third-party`) |
| `JWT_TOKEN` | Bearer JWT — lives ~2h, **paste a fresh one before each run** |
| `WALLET_ADDRESS`, `EMAIL` | seeded developer identity |
| `API_KEY_ID` | reuse an existing key row (optional) |
| `API_KEY_SECRET` | pre-supplied tpk_ secret; blank → suite mints one |
| `MANUAL_CHECKOUT` | `true` to pause for real Stripe payment |
| `CHECKOUT_PLAN_CODE` | fixed plan to use for checkout (default `100gb_1m`) |

> JWTs expire in ~2h. When JWT-gated suites fail with
> `AUTH_REQUIRED`, mint a fresh token and replace `JWT_TOKEN`.

## Run

```bash
npm test                 # all suites, sequential
npm run test:verbose     # with per-test names
npm run test:report      # run + write test-results.json + refresh BUG_REPORT.md
npm run coverage:check   # planned (TEST_CASES.md) vs executed

# per module
npm run test:auth
npm run test:registry
npm run test:plans
npm run test:subs
npm run test:keys
npm run test:files
npm run test:dashboard
npm run test:webhook
npm run test:errors

# manual Stripe checkout (pauses for browser payment)
npm run test:checkout
```

HTML report: `qa/test-report.html`.

## Auth schemes

- **JWT routes** (auth/plans/subs/keys/dashboard/registry): `Authorization: Bearer <jwt>`.
- **File routes**: `Authorization: ApiKey tpk_<secret>`. The suite mints a key via
  `POST /api-keys` at setup (account needs active sub + ZKP complete) and revokes
  it on teardown.

## Envelope dialects

Two response shapes are handled transparently by `tests/helpers/response-normalizer.ts`:
- **third-party-service**: `{...}` / `{ error: { code, message } }`
- **storage-service legacy** (`GET/DELETE /files`): `{ success, data }` / `{ success:false, error, code }`

## Manual Stripe checkout

1. `MANUAL_CHECKOUT=true` in `.env.test`.
2. `npm run test:checkout`.
3. TC-SUB-006 prints the Stripe URL and polls `/subscriptions/me`.
4. Pay with `4242 4242 4242 4242` in the browser.
5. Test passes when the sub goes `active` (10-min timeout otherwise).

## After each run

1. `npm run test:report` refreshes `BUG_REPORT.md` Summary + Failing Tests.
2. Triage each failure into a `BUG-NNN` entry (cross-reference its TC-ID + paste `X-Correlation-ID`).
3. Update the execution summary in `TEST_CASES.md`.

## Layout

```
qa/
├── .env.test                 # config (gitignored)
├── package.json  jest.config.js  tsconfig.json
├── TEST_PLAN.md  TEST_CASES.md  BUG_REPORT.md  README.md
├── tests/
│   ├── setup.ts
│   ├── helpers/
│   │   ├── api-client.ts        # axios wrapper, Bearer+ApiKey, X-Correlation-ID
│   │   ├── session.ts           # JWT loader + API-key minter/cleanup
│   │   ├── response-normalizer.ts  # both envelope dialects
│   │   ├── generators.ts        # runId, fileId, multipart, validators
│   │   └── manual-gate.ts       # Stripe checkout pause/poll
│   └── api/                     # 9 spec files
└── scripts/
    ├── update-bugs-report.js
    └── coverage-check.js
```
