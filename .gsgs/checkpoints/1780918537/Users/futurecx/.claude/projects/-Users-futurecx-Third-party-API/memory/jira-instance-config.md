---
name: jira-instance-config
description: Current Jira instance/project for the Third-Party API QA work
metadata: 
  node_type: memory
  type: reference
  originSessionId: e0d7b1c4-0a26-4a93-951f-53f3e8d742be
---

Jira for the Third-Party API QA work (as of 2026-06-08):

- **Host:** futurecx.atlassian.net
- **Account:** sithum@futurecx.com (accountId `712020:d1d0c155-e60a-41d9-8ca3-0ca151ef2191`)
- **Project:** BETHEL — "Bethel Web/App/Desktop Application" (id 10135); issue types include `Bug`
- Credentials live in project `.env` (`JIRA_HOST`, `JIRA_EMAIL`, `JIRA_TOKEN`, `JIRA_PROJECT=BETHEL`).
- Sync script: `scripts/rag/jira-sync.js`; source of truth `qa/bugs.json`.

Migrated from the old instance `sithumravishka1.atlassian.net` / project `SCRUM` (old `SCRUM-*` keys cleared from bugs.json). BUG-007 is linked to existing ticket **BETHEL-1709**. See [[jira-filing-rules]] for how to file.
