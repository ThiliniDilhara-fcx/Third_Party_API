---
name: jira-filing-rules
description: "How to file bugs to Jira for the Third-Party API project (reporter, required fields, no auto test runs)"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: e0d7b1c4-0a26-4a93-951f-53f3e8d742be
---

When filing bugs to Jira for the Third-Party API QA work (futurecx.atlassian.net, project BETHEL):

- **Reporter is always `thilini` (thilini@futurecx.com)** — do not ask for reporter.
- **Always ASK (never auto-fill)**: assignee (who to fix it), start date, due date, board/space — and the other required fields one by one. The `jira-fields-gate` hook requires 9 fields on issue creation: space, column, assignee, reporter, labels, team, start date, due date, estimate.
- **Never auto-assign silently** — always ask who to assign each bug to.
- **Do NOT re-run the full API test suite** to file or update bugs — work from existing findings in `qa/bugs.json`.
- **QA verifier in comments is "Thilini Dilhara"** (not sithum). Comments are authored by the shared `.env` token (sithum@futurecx.com) unless Thilini's own token is provided, so credit Thilini in the comment text.
- **Retest → status rule:** if a bug is FULLY verified fixed, move its Jira ticket to **Done**. If only partially fixed (some sub-issues fixed, core still failing), keep it in **Testing** and comment the partial result.

**Why:** the user (thilini, QA) wants control over Jira field values and does not want repeated full API test runs burning time/tokens.

**How to apply:** before creating any BETHEL ticket, gather the fields by asking; default reporter to thilini; file from bugs.json data without re-testing. Related: [[jira-instance-config]].
