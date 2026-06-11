# AGENTS.md — gSGS v5 Agent Configuration
# Place in your project root. Claude Code reads this automatically.

## Framework
gSGS v5 Team Framework. Skills: ~/.claude/skills/gsgs/
Org: CEO → CTO → Head of Engineering → EM + TL → SE + BA + SD + JD → QA + DevOps + Designer

## Current Session User
# Claude sets this when the user identifies themselves at session start
current_user_name: [set by Claude on first session]
current_user_role: [PM | CTO | Head of Engineering | EM | TL | SE | BA | SD | JD | QA | DevOps | Designer]

## Team Members (fill in your actual team)
team:
  - name: [Name]
    role: [Role]
    focus: [What they work on]

## Mandatory
1. /ctx load at start of every session
2. Never skip phases. Never code before Phase 5 (TDD).
3. Update STATUS.md after every task and phase.
4. Run /self-eval after every phase output.

## Project Stack — FILL THESE IN
language: typescript
framework: nextjs
test_runner: jest
lint: eslint
build: "npm run build"
language_pack: typescript  # typescript|go|rust|ios|android|data|terraform

## Test Commands
test: npm test
coverage: npm test -- --coverage
lint: npm run lint
build: npm run build

## Model Routing (cuts cost 60-70%)
discovery:      claude-opus-4
architecture:   claude-opus-4
implementation: claude-sonnet-4-5
review:         claude-sonnet-4-5
atomic_tasks:   claude-haiku-4-5
context:        claude-haiku-4-5
docs:           claude-haiku-4-5
devops:         claude-haiku-4-5

## MCP Integrations (uncomment what you have)
# mcp_github: enabled
# mcp_linear: enabled
# mcp_sentry: enabled
# mcp_datadog: enabled
# mcp_slack: enabled

## Observability
metrics_file: .gsgs/metrics.json
track_cost: true
track_time: true
track_coverage: true

## Handoff Agent
# Auto-fires when all Phase 4 tasks are [DONE]
# Writes qa/HANDOFF.md with: changed files, risk flags, acceptance criteria checklist
# Blocks if any Phase 4 task is not [DONE] or S1/S2 bugs are open
handoff_agent: enabled
handoff_output: qa/HANDOFF.md
handoff_block_on_open_bugs: true

## Cost Tracker Agent
# Auto-fires at session end and every phase gate pass
# Records phase status, model used, task counts, eval scores to .gsgs/metrics.json
# Silent — one-line confirmation only
cost_tracker: enabled
cost_tracker_output: .gsgs/metrics.json

## Parallel
parallel_enabled: true
max_agents: 4

## Command Allowlist
# Claude runs these automatically — no approval needed
auto_approve:
  - git status
  - git diff
  - git log
  - git add
  - git commit
  - npm test
  - npm run lint
  - npm run build
  - bun test
  - bun run lint
  - cargo test
  - cargo clippy
  - npx playwright test
  - npx tsc --noEmit

# Claude MUST ask before running these
always_ask:
  - git push
  - git push --force
  - git reset --hard
  - git branch -D
  - rm -rf
  - DROP TABLE
  - database migrations (bun run db:migrate, prisma migrate deploy)
  - npm publish
  - any production deployment
  - gh release create

## Do Not Touch
- .env files
- package-lock.json
- Database migrations once merged
- SPEC.md once approved
- .gsgs/chromium.token
- .gsgs/cookies.json
