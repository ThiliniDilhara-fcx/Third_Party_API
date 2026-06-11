# Design — [Feature Name]
_Generated: [date] | Sprint: [ID] | Owner: TL_
_Cross-ref: spec/requirements.md | spec/tasks.md_

---

## Architecture Overview

[2–3 paragraphs. What components exist, how they communicate,
what changes from current state, key architectural decisions made.]

---

## Component Breakdown

| Component | Responsibility | New / Modified / Unchanged |
|-----------|---------------|---------------------------|
| [component] | [what it does] | New |
| [component] | [what it does] | Modified |

---

## Data Model

```typescript
// Match your project's stack (TypeScript, SQL schema, Go struct, etc.)
interface [ModelName] {
  id:        string;    // UUID
  [field]:   [type];    // [purpose]
  createdAt: Date;
  updatedAt: Date;
}
```

**DB migrations needed:** [yes / no — list tables affected]

---

## API Contracts

### [METHOD] /api/[path]

**Purpose:** [what this endpoint does]
**Auth:** [required / not required / role]
**Rate limit:** [limit or none]

Request:
```json
{
  "[field]": "[type — string / number / boolean]"
}
```

Response 200:
```json
{
  "[field]": "[value]"
}
```

| Status | Reason |
|--------|--------|
| 400 | [validation failure] |
| 401 | [not authenticated] |
| 403 | [not authorised] |
| 404 | [resource not found] |
| 500 | [internal error] |

---

## Sequence Diagram

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant DB

  Client->>API: [request]
  API->>DB: [query]
  DB-->>API: [result]
  API-->>Client: [response]
```

---

## Error Handling Strategy

| Error Type | Detection | User-facing message | Internal action |
|-----------|-----------|--------------------|--------------  |
| Validation | Input check | "Invalid [field]" | Log warn |
| Auth | JWT verify | "Unauthorised" | Log warn + track |
| Not found | DB query | "Not found" | Log info |
| Server | Try/catch | "Something went wrong" | Log error + alert |

---

## File Map

| File Path | Purpose | Action | Assigned |
|-----------|---------|--------|---------|
| `src/[path]` | [purpose] | Create | SD |
| `src/[path]` | [purpose] | Modify | SD |
| `tests/[path]` | [what it tests] | Create | QA |

---

## Security Design

- [ ] Input validation on: [list fields]
- [ ] Auth required on: [list routes]
- [ ] Sensitive data encrypted: [fields + algorithm]
- [ ] Rate limiting: [endpoints + limits]
- [ ] Secrets stored in: .env (never hardcoded)

---

## Performance Design

- Target latency: [e.g. < 200ms p99]
- Caching: [none / Redis / CDN — key strategy]
- DB indexes needed: [list fields]
- Expected load: [req/s or concurrent users]

---

## Open Technical Questions

> Must be resolved before Phase 4 starts.

- [ ] TQ-01: [question] → Options: [A] / [B] → Owner: [who] → Deadline: [date]
- [ ] TQ-02: [question] → Options: [A] / [B] → Owner: [who] → Deadline: [date]

---

_Approved by TL: [ ] | Date: [date] | Next: spec/tasks.md_
