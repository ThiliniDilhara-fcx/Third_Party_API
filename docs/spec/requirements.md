# Requirements — [Feature Name]
_Generated: [date] | Sprint: [ID] | Owner: PM_
_Cross-ref: spec/design.md | spec/tasks.md_

---

## Problem Statement

> One paragraph. Users currently can't X, which causes Y. We fix this by Z.

[Write here]

---

## User Stories

### US-01 — [Story title]

> As a [user type], I want to [action] so that [benefit].

**Acceptance Criteria (EARS format):**
- AC-01: THE System SHALL [mandatory action]
- AC-02: WHEN [trigger] THE System SHALL [response]
- AC-03: IF [condition] THEN THE System SHALL [action]

**Edge Cases:**
- EC-01: [edge case → expected behaviour]
- EC-02: [edge case → expected behaviour]

**Out of scope for this story:**
- [item — reason]

---

### US-02 — [Story title]

> As a [user type], I want to [action] so that [benefit].

**Acceptance Criteria (EARS format):**
- AC-01: THE System SHALL [mandatory action]
- AC-02: WHEN [trigger] THE System SHALL [response]

**Edge Cases:**
- EC-01: [edge case → expected behaviour]

---

## Assumptions Made Explicit

- [ ] ASSUME-01: [assumption] → Impact if wrong: [impact]
- [ ] ASSUME-02: [assumption] → Impact if wrong: [impact]

---

## Non-Functional Requirements

| Category | Requirement | Measurable Target |
|----------|------------|-------------------|
| Performance | Response time | < 200ms p99 |
| Availability | Uptime | 99.9% |
| Security | Auth required | Yes — JWT |
| Scale | Concurrent users | 1,000 |

---

## Completeness Score

| Dimension | Score (0–2) | Notes |
|-----------|------------|-------|
| User stories | /2 | |
| Acceptance criteria | /2 | |
| Edge cases | /2 | |
| Non-functional | /2 | |
| Assumptions explicit | /2 | |
| **Total** | **/10** | Gate: ≥ 7 to proceed to design.md |

_Approved by PM: [ ] | Date: [date]_
