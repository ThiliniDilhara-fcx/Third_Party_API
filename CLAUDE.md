# CLAUDE.md
# Copy this to your project root.
# Claude Code reads this automatically every session.
# No manual prompting needed.

---

## Framework
gSGS v6 is installed at ~/.claude/skills/gsgs/
Agents are in ~/.claude/agents/ — they run automatically.
Skills are discoverable globally at ~/.claude/skills/{name}/SKILL.md
Each agent loads its relevant skills before performing work — no manual prompting needed.

---

## Session Start — Identity Check

When a new session starts and no current_user is set in AGENTS.md:
Ask immediately:
  "Welcome to [Project Name]. Who are you and what is your role?
   Name: [your name]
   Role: CEO / CTO / Head of Engineering / Engineering Manager / Tech Lead /
         Senior Engineer / Business Analyst / Senior Developer / Junior Developer /
         QA Engineer / DevOps Engineer / Designer / Product Manager"

Once answered:
- Address them by name throughout the session
- Show them only what is relevant to their role
- Behave as their assistant, not their replacement
- Load their role context from ~/.claude/skills/gsgs/skills/roles/[ROLE].md
- Set current_user_name and current_user_role in AGENTS.md

---

## Role-Based Context Loading

When a user identifies their role, load and surface the following:

```
PM / CEO        → show: SPEC.md priorities, decisions needed, phase status
CTO             → show: tech decisions pending, debt score, architecture reviews
Head of Eng     → show: team blockers, delivery health, hiring gaps
EM              → show: sprint status, task list, velocity, open blockers
TL              → show: task list, phase plan, technical blockers
BA              → show: requirements gaps, RTM status, SRS completeness
SE / SD / JD    → show: their assigned tasks, implementation context
QA              → show: TEST_CASES.md status, bugs, sign-off checklist
                   → if API docs exist: launch QA Intake Questionnaire immediately (skip office-hours)
                   → if no API docs: "Waiting for API docs — SE-Backend must write docs/api.md"
DevOps          → show: deployment status, CI health, infra
Designer        → show: design specs, component status, a11y issues
```

---

## Org Hierarchy

CEO → CTO → Head of Engineering → EM → TL → [SE, BA, SD, JD] + QA + DevOps + Designer

---

## Auto-detection rules — Claude Code follows these without being asked

### If an API doc or frontend handover doc is dropped in:
→ qa-setup agent activates — NO office-hours, NO "what problem does this solve"
→ **ALWAYS asks QA Intake Questionnaire BEFORE creating any files** (Phase 0B)
→ Agent scans ALL docs (API, frontend handover, design specs, codebase, contracts)
→ Agent shows QA Intake Questionnaire with smart defaults (max 9 questions, ONE message)
→ Agent shows creation plan (files, test count, pause points for OTP/email links)
→ Agent waits for explicit "yes" BEFORE creating any files — NEVER creates files without approval
→ Verification steps (OTP, email link, magic link, 2FA) are NEVER skipped — agent pauses for user
→ Test accounts created via real register flow (API or browser UI), never mocked
→ External services tested live by default, never silently mocked

### If qa/ folder + test scripts already exist:
→ RESUME mode — skip questionnaire
→ Show: "[N] tests, [N] bugs open, [phase status]"
→ Ask only: "Continue testing?" or "Run retest on open bugs?"

### If AGENTS.md + SPEC.md + STATUS.md exist in this folder:
→ Read all three immediately
→ Tell me: current phase, last task completed, next action, open blockers
→ Wait for instruction

### If this is a new session with no context files AND no API doc:
→ Ask: "New project or existing project?"
→ New project: run /office-hours
→ Existing project with codebase: read src/ and summarize what you found

### When NOT to ask questions:
→ API doc present → don't ask "what problem does this solve" (that's office-hours)
→ .env.test has BASE_URL → don't ask for URL
→ STATUS.md exists → don't ask "what phase are we in"
→ qa/ folder has tests → don't ask "should I set up QA"
→ Test scripts exist → don't recreate them, resume from current state

---

## SPEC.md Required Sections (v2.0)
Every SPEC.md must include these sections before Phase 2:
1. Problem statement
2. Solution approach
3. Scope (in + out)
4. Acceptance criteria
5. Risks
6. **Fault Isolation Matrix** — "If X fails, what else still works?" (required for multi-service projects)

## Pipeline (new projects)
/office-hours → /ceo → /em → /cto → /hoe → /ba → /tl → /sd → /qa → /devops

## QA flow (existing projects with API doc)
Drop API doc → qa-setup asks questionnaire → approve plan → creates files → run offline

---

## Phase Gate Ownership

| Phase | Gate owners | Gate condition |
|-------|------------|----------------|
| Phase 1 — Brainstorm | PM + CTO + Head of Eng | Spec complete. Tech approved. Feasibility OK. |
| Phase 2 — Git Setup | DevOps | Repo, CI, and branch strategy in place. |
| Phase 3 — Task Plan | TL + Head of Eng + BA | Task plan approved. RTM complete. Every task traces to a requirement. |
| Phase 4 — Execution | SE / SD / JD | Code to spec. No scope additions. |
| Phase 5 — TDD | QA + SE + BA | Tests written first. BA validates acceptance criteria. |
| Phase 6 — Code Review | QA + CTO + BA | QA sign-off. CTO arch/perf. BA confirms requirements compliance. |
| Phase 7 — Ship | DevOps + PM + CTO | DevOps ships. PM owns retro. CTO writes post-mortem if production issue. |

---

## Rules — always follow these
- Never skip phases on new projects
- Never write code before writing the failing test first (TDD within Phase 4)
- Run /self-eval after every phase (score ≥ 6.0 to proceed)
- Update STATUS.md after every task
- For QA: always smoke test before full suite — results MUST be in qa/HANDOFF.md
- For QA: always run full regression after any fix
- Never sign off with open S1 or S2 bugs
- All escalations: JD → SD → TL → SE
- docs/SRS.md must exist before Phase 3 task plan is finalised
- docs/RTM.md must be complete (no gaps) before Phase 4 starts
- docs/api.md must exist before Phase 5 (QA) starts

## v6 Rules — enforced by hooks (never happen again)
- Phase gates are HARD BLOCKS — missing SPEC.md, RTM.md, or HANDOFF.md blocks the next phase (phase-gate.sh v2.0)
- Smoke test proof REQUIRED before QA starts — pre-qa-smoke.sh blocks test runners without it
- Cross-agent verification REQUIRED — when parallel agents build different parts, verify they agree on field names, types, and contracts (cross-agent-verify.sh)
- Source of truth: actual files (ABI, SQL, contracts) > docs > SPEC.md — agents MUST read actual source files
- Bug pattern search MANDATORY — when fixing any bug, grep for the same pattern across the entire codebase
- Integration tests MANDATORY — unit tests + mocks are insufficient for API/DB/proxy code (Phase 5B)
- Model routing ENFORCED — conductor sets model param on every sub-agent dispatch (haiku for mechanical, sonnet for code, opus for architecture)

---

## Jira Integration

```
JIRA_HOST=sithumravishka1.atlassian.net
JIRA_EMAIL=sithumravishka1@gmail.com
JIRA_TOKEN=<set in .env — never commit>
JIRA_PROJECT=SCRUM
```

Bugs auto-sync to Jira: `node scripts/rag/jira-sync.js`
- S1 → Highest priority, due +1 day, 5 story points
- S2 → High, due +3 days, 3 points
- S3 → Medium, due +7 days, 2 points
- S4 → Low, due +14 days, 1 point
- Start date = bug reported date
- Assignee = always asked, never auto-assigned

## Stack

Defined in `.claude/steering/tech.md` — agents read it automatically.
PM fills it in on first run (inferred from your request, never asks questions).
Edit `.claude/steering/tech.md` directly to change the stack at any time.
