# SPEC: [Feature / Project Name]
_Last updated: [date] | Sprint: [version] | Owner: [SE name]_

> **Instructions:** Fill this out in Phase 1 with PM + TL. Do not skip sections.
> Delete instruction lines (starting with >) before committing.

---

## Problem Statement

> One paragraph. What user pain does this solve? Answer from PM's forcing questions.
> Start with: "Users currently can't... which means... We will fix this by..."

[Write here]

---

## Success Criteria

> These become QA's acceptance checklist in Phase 5/6. Must be measurable.

- [ ] [Criterion 1: specific, testable outcome]
- [ ] [Criterion 2: specific, testable outcome]
- [ ] [Criterion 3: specific, testable outcome]

---

## Scope — In

> What we ARE building in this sprint. Be specific. No vague items.

- [Feature/behavior 1]
- [Feature/behavior 2]

---

## Scope — Out

> What we are NOT building. Explicitly list things discussed but deferred.
> This prevents scope creep during execution.

- [Deferred item 1 — reason]
- [Deferred item 2 — reason]

---

## Technical Approach

> TL writes this section after the architecture discussion in Phase 1.

### Data Model

```
[Schema / types / shapes — use pseudocode or actual types]
```

### API Contracts

```
[Function signatures, REST endpoints, or event schemas]
[Example:]
POST /api/auth/reset-password
  body: { email: string }
  returns: { success: boolean, message: string }
  errors: 400 (invalid email), 404 (user not found), 429 (rate limited)
```

### Key Files

| File Path | Purpose | Assigned to |
|-----------|---------|------------|
| `src/...` | [what it does] | SD / JD |
| `tests/...` | [what it tests] | QA |

### Dependencies

> External libraries, services, or APIs this feature touches.

- [Dependency 1 — why it's needed]
- [Dependency 2 — why it's needed]

### Performance Constraints

- Max latency: [e.g., "API response under 200ms p99"]
- Data volume: [e.g., "handles 10K concurrent users"]
- Rate limits: [e.g., "max 5 reset requests per hour per email"]

---

## Security Requirements

> QA uses this for the /qa security check in Phase 6.

- Authentication required: [yes/no — which routes/functions]
- Sensitive data: [what data, how it's protected]
- Input validation: [what inputs, what validation rules]
- Rate limiting: [what actions, what limits]

---

## Risk Register

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| [Risk 1] | High/Med/Low | High/Med/Low | [How we handle it] |
| [Risk 2] | High/Med/Low | High/Med/Low | [How we handle it] |

---

## Explicitly Out of Scope

> Parking lot — things discussed but decided against. Prevents re-litigation mid-sprint.

- [Topic 1 — why we're not doing it now]
- [Topic 2 — why we're not doing it now]

---

_Approved by SE: [ ] | Date: [date] | Next: Phase 2 → /devops setup_
