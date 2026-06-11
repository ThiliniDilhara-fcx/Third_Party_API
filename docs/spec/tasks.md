# Tasks — [Feature Name]
_Generated: [date] | Sprint: [ID] | Owner: TL_
_Cross-ref: spec/requirements.md | spec/design.md_

---

## Summary

| Total tasks | Wave 1 (parallel) | Wave 2 | Wave 3 (QA + Ship) |
|-------------|-------------------|--------|---------------------|
| [N] | [N] | [N] | [N] |

Parallel speedup vs sequential: ~[N]x

---

## Wave 1 — Foundation (no dependencies — run in parallel)

> All Wave 1 tasks can start simultaneously. Assign to parallel agents.

- [ ] **TASK-01** — [title]
  - Requirement: US-01 / AC-01, AC-02
  - Files: `src/[path]` (create)
  - Assigned: SD
  - Done when: [specific measurable condition]

- [ ] **TASK-02** — [title]
  - Requirement: US-01 / AC-03
  - Files: `src/[path]` (create)
  - Assigned: SD
  - Done when: [specific measurable condition]

- [ ] **TASK-03** — [title]
  - Requirement: US-02 / AC-01
  - Files: `src/[path]` (create)
  - Assigned: SD
  - Done when: [specific measurable condition]

---

## Wave 2 — Integration (start after ALL Wave 1 tasks are done)

- [ ] **TASK-04** — [title]
  - Requirement: US-02 / AC-02
  - Depends on: TASK-01, TASK-02
  - Files: `src/[path]` (modify)
  - Assigned: SD
  - Done when: [specific measurable condition]

- [ ] **TASK-05** — [title]
  - Requirement: US-02 / AC-03
  - Depends on: TASK-03
  - Files: `src/[path]` (modify)
  - Assigned: SD
  - Done when: [specific measurable condition]

---

## Wave 3 — Test + Ship (start after ALL Wave 2 tasks are done)

- [ ] **TASK-06** — Write and run test suite against requirements.md
  - Requirement: ALL AC items
  - Depends on: TASK-04, TASK-05
  - Files: `tests/[path]` (create)
  - Assigned: QA
  - Done when: All AC items have ≥1 passing test, 0 S1/S2 bugs open

- [ ] **TASK-07** — Deploy + release
  - Depends on: TASK-06
  - Files: CI config, deploy scripts
  - Assigned: DevOps
  - Done when: Live URL confirmed, smoke test green, rollback plan documented

---

## Dependency Map

```
TASK-01 ──┐
           ├──► TASK-04 ──┐
TASK-02 ──┘                ├──► TASK-06 ──► TASK-07
TASK-03 ──────► TASK-05 ──┘
```

---

## Requirement Traceability Matrix

| Task | User Story | Acceptance Criterion | File |
|------|-----------|---------------------|------|
| TASK-01 | US-01 | AC-01, AC-02 | `src/[path]` |
| TASK-02 | US-01 | AC-03 | `src/[path]` |
| TASK-03 | US-02 | AC-01 | `src/[path]` |
| TASK-04 | US-02 | AC-02 | `src/[path]` |
| TASK-05 | US-02 | AC-03 | `src/[path]` |
| TASK-06 | ALL | ALL AC | `tests/` |
| TASK-07 | — | — | deploy |

**Coverage check:**
- requirements.md defines: [N] AC items
- tasks.md covers: [N] AC items
- Uncovered: [list or "none"]

_Status: READY / NOT READY_

---

_Approved by TL: [ ] | Date: [date] | Next: Phase 4 → /orchestrate_
