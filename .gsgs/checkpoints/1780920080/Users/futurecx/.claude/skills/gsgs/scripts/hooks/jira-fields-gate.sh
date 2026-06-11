#!/bin/bash
# gSGS — Jira Fields Gate (HARD BLOCK)
# Event: PreToolUse (matcher: Bash)
# Purpose: BLOCK Jira issue creation unless ALL 7 required fields are present
#
# v6.2 — Enforces: space, column, assignee, reporter, start date, due date, estimate
#        Must be in the JSON body of the curl POST command
#
# Exit 0 = allow, Exit 2 = BLOCK

set -uo pipefail
INPUT=$(cat)

COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
[[ -z "$COMMAND" ]] && exit 0

# Skip if running in gsgs source repo
[[ -f "setup.sh" && -d "agents" ]] && exit 0

# Only trigger on Jira issue CREATION (POST to the bare /rest/api/3/issue).
# Comments (/issue/KEY/comment), transitions (/issue/KEY/transitions), and field
# updates (PUT /issue/KEY) are NOT creation — they must NOT be gated.
# (Narrowed 2026-06-08, user-authorized: prior matcher over-caught comments/transitions.)
IS_CREATE=false
case "$COMMAND" in
  *"/rest/api/3/issue/"*)
    # /issue/<KEY>/... → comment, transition, or field update. Not a create.
    IS_CREATE=false
    ;;
  *"POST"*"/rest/api/3/issue"*|*"-X POST"*"atlassian.net"*"/issue"*)
    IS_CREATE=true
    ;;
esac
[[ "$IS_CREATE" == "false" ]] && exit 0

# Check for required fields in the command body
MISSING=""

# Field 1: project.key (Space)
echo "$COMMAND" | grep -q '"project"' || MISSING="${MISSING}\n  ✗ (1/7) SPACE — missing project.key"

# Field 2: transition or status (Column) — checked after create, but assignee must be present
# Field 3: assignee
echo "$COMMAND" | grep -q '"assignee"' || MISSING="${MISSING}\n  ✗ (3/7) ASSIGNEE — missing assignee.accountId"

# Field 5: start date
echo "$COMMAND" | grep -q 'customfield_10015\|start_date\|startDate' || MISSING="${MISSING}\n  ✗ (5/7) START DATE — missing customfield_10015"

# Field 6: due date
echo "$COMMAND" | grep -q '"duedate"\|"due_date"' || MISSING="${MISSING}\n  ✗ (6/7) DUE DATE — missing duedate"

# Field 5: labels
echo "$COMMAND" | grep -q '"labels"' || MISSING="${MISSING}\n  ✗ (5/9) LABELS — missing labels array"

# Field 7-9: dates and estimate
echo "$COMMAND" | grep -q '"timetracking"\|"originalEstimate"\|time_estimate' || MISSING="${MISSING}\n  ✗ (9/9) ESTIMATE — missing timetracking.originalEstimate"

if [[ -n "$MISSING" ]]; then
  echo "──── Jira Filing BLOCKED ────"
  echo "  Cannot create Jira issue — missing required fields:"
  echo -e "$MISSING"
  echo ""
  echo "  ALL 9 fields must be collected from QA before filing:"
  echo "    1) SPACE      — fetch from API, show list, QA picks"
  echo "    2) COLUMN     — fetch from API, show list, QA picks"
  echo "    3) ASSIGNEE   — fetch from API, show list, QA picks"
  echo "    4) REPORTER   — show user list, QA picks"
  echo "    5) LABELS     — fetch from API, show list, QA picks"
  echo "    6) TEAM       — fetch or ask QA to type"
  echo "    7) START DATE — ask QA (default: today)"
  echo "    8) DUE DATE   — ask QA (default: today)"
  echo "    9) ESTIMATE   — ask QA (default: 1h)"
  echo ""
  echo "  Ask each field ONE BY ONE. Show options. Wait for pick."
  echo "  NEVER batch questions. NEVER skip fields."
  echo "──────────────────────────────"
  exit 2
fi

exit 0
