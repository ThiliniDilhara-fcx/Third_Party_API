# gSGS Framework Feedback — QA Automation Session (2026-06-03)

Real friction from running Phase 5 (QA) on the Third-Party API, what we had to script
to get unblocked, and where the gSGS framework should improve so the next QA run
doesn't hit the same walls.

---

## 1. Issues we suffered

| # | Issue | Impact | Root cause |
|---|-------|--------|-----------|
| 1 | **Jira sync was documented but never scaffolded** | Bugs could not reach Jira at all | `CLAUDE.md` + `qa-reviewer.md` reference `scripts/rag/jira-sync.js` and `bugs.json`, but `init-project.sh` creates neither. Dead reference. |
| 2 | **qa-setup wrote bugs only as markdown** | No machine-readable source of truth; Jira sync had nothing to read | qa-setup agent populated `BUG_REPORT.md` but not `bugs.json`, which the qa-reviewer contract calls the source of truth. |
| 3 | **Expired seeded JWTs** | 68/80 tests fail-fast on first run; wasted a full run | Tokens live ~2h and were issued days earlier. No refresh helper, no pre-run expiry check. |
| 4 | **`.env.test` typo (`WALLET_ADDRESS=00x…`)** | 2 false failures (TC-AUTH-001/004) that looked like server bugs | No validation of env config shape (address/hex/JWT) before the suite runs. |
| 5 | **Manual Stripe gate blocked by env state** | Could not generate a checkout URL on the configured account | Account had a cancelled-in-grace sub → `409 IN_GRACE`; `change-plan` 500'd. Harness assumed a clean account. |
| 6 | **Reporter field ambiguity** | "QA Engineer" in the report ≠ Jira system reporter (tied to API token) | Framework never documents that `bugs.json.reporter` renders into description text, not the Jira reporter field. |
| 7 | **No authorization gate before external writes** | Auto-filing a newly-found bug to Jira was correctly blocked mid-run | The pipeline has no explicit "ask before filing to external system" step; it relied on the harness classifier to stop it. |
| 8 | **False-positive bug filed to Jira (BUG-003)** | A non-bug reached Jira and had to be closed; wasted reviewer trust | qa-setup wrote assertions from the doc's *ambiguous wording* ("rotates the secret") without probing the live API. `regenerate` is actually correct revoke-and-replace — the **test was wrong**, not the server. |
| 9 | **Skipped happy-path was invisible** | `POST /subscriptions/cancel` happy-path was silently skipped (code comment only); only surfaced when the user asked | No coverage report lists skipped / negative-only / partial endpoints. Skips hide in comments. |
| 10 | **Secret-shown-once not captured** | Minted an API key, logged only the prefix → full `tpk_` secret unrecoverable | No helper to persist a minted secret (gitignored) for reuse within the run. |
| 11 | **JWT expiry hit repeatedly (3×)** | Re-pasted tokens mid-session each time a suite ran >2h after issue | Same root cause as #3 — still no refresh helper or expiry pre-check. |
| 12 | **`X-Correlation-ID: unknown` on file upload** | Doc says the gateway always sets a real correlation id; couldn't correlate the upload to server logs | Minor real finding — gateway not populating the header on the file route. |

---

## 2. What we scripted to get unblocked

- **`scripts/rag/jira-sync.js`** (built from scratch) — reads `qa/bugs.json`, creates issues
  (type Bug, ADF description, priority/labels from severity), writes `jira_key` back, and
  is idempotent (re-run updates instead of duplicating). Flags: `--dry-run`, `--bug`, `--export`.
- **`qa/bugs.json`** — the machine-readable bug source of truth the framework assumes exists.
- **Direct `curl` probes** — to characterize behaviour before filing (proved the `regenerate`
  revoke-and-replace flow and the `social/challenge` `expiresAt` type, so bugs were facts not guesses).
- **`.env.test` repair** — fixed the wallet-address typo that was masking as a server bug.
- **Test corrections grounded in probed behaviour** — rewrote TC-KEY-006/008 to the real
  revoke-and-replace contract and added TC-KEY-008b (idempotent re-revoke 404); added a
  grace-aware, ordering-safe TC-SUB-011b cancel happy-path. Closed BUG-003 with an explanatory
  comment + transition to Done.
- **Real end-to-end file upload** — pushed a 42 KB `.avif` through the full ZKP pipeline
  (encrypt → IPFS pin → credential → claim) to prove the upload path, not just error cases.

---

## 3. Where gSGS should improve

**Bootstrap (`init-project.sh`)**
- Ship `scripts/rag/jira-sync.js` + a `qa/bugs.json` stub whenever the project type is `api`/`backend`
  **or** Jira creds are detected in `.env`. Don't reference a script the bootstrapper doesn't create.
- Run Step 0 stack inference **even on the QA fast-track** — `tech.md` was left full of `[placeholders]`.

**qa-setup agent**
- Write `bugs.json` as the **primary** artifact and render `BUG_REPORT.md` from it — not the reverse.
  Markdown should be a view, JSON the source (as qa-reviewer already states).
- Emit a `.env.test` **validator** (hex/address/JWT-shape + JWT-expiry check) that runs in `beforeAll`
  and prints "paste a fresh token / fix WALLET_ADDRESS" instead of surfacing as test failures.

**Auth / tokens**
- Add a documented **token-refresh helper** (or a clearly-flagged manual step) so an expired JWT is a
  one-line fix, not a 2-hour expiry trap discovered mid-run.

**Manual gates (Stripe, etc.)**
- Make gates **environment-state aware**: detect existing/grace subscriptions and either pick the
  unblocked path (`change-plan` vs new sub) or tell the user up front that a clean account is needed.

**Bug → Jira workflow**
- Add an explicit **triage/authorization gate**: "N new bugs found — file to Jira? (assignee?)" before
  any external write. Matches the harness's safety behaviour instead of fighting it.
- **Probe before filing.** Require a "verified against live API" flag on a bug before sync. BUG-003 was
  a false positive filed straight from an ambiguous doc line — a mandatory probe step would have caught it.
- Document the **reporter-field semantics**: `bugs.json.reporter` is report content; the Jira system
  reporter is the API-token owner unless a per-user token / impersonation is configured.

**Test authoring (qa-setup)**
- When the doc is **ambiguous** (e.g. "rotates the secret"), the agent must probe the live endpoint and
  assert the *observed* contract — not guess. Guessed assertions become false bugs.
- **Surface skips explicitly.** Emit a coverage report flagging endpoints that are negative-only,
  partial, or skipped (and why). No more skips buried in code comments.
- Add a **minted-secret cache** (gitignored) so a `tpk_` secret shown once is reusable within the run.

**Observability**
- Assert **`X-Correlation-ID`** is a real value on every proxied response — it was `unknown` on file
  upload, which would break log correlation in production triage.

---

## 4. One-line takeaways

- The framework **promises** a Jira pipeline it doesn't **install** — close that gap.
- **JSON-first, markdown-rendered** — enforce it in qa-setup, not just qa-reviewer docs.
- **Validate config and detect env state before testing** — most of our "bugs" early on were setup, not server.
- **Gate external writes behind an explicit ask** — it's both safer and matches the harness.
- **Probe before you assert (and before you file).** Our one false-positive bug (BUG-003) came from a
  guessed assertion on an ambiguous doc line. Tests and bugs must reflect *observed* behaviour, not docs.
- **Make skipped coverage loud, not a comment** — a skip the user has to ask about is a coverage gap in disguise.
