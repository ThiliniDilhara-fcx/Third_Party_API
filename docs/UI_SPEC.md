# UI_SPEC.md
# Frontend UI Specification
# Project: [Project Name]
# Version: [v1.0]
# Created by: [Designer / Developer]
# Date: [YYYY-MM-DD]
#
# HOW TO FILL THIS:
#   Option A — Designer fills from design output (Claude /design-full or Figma)
#   Option B — Developer fills by reading the codebase (src/ folder)
#
# QA uses this file to write TEST_CASES_UI.md and Playwright e2e tests.
# Every screen + every action + every expected result must be documented here.

---

## How to Fill This Document

### Option A — You have design output (Claude /design-full)
Read docs/DESIGN.md and every component spec.
For each component copy the states and expected behavior into this file.

### Option B — You have codebase only
Read every component in src/.
For each component extract:
  - What it renders in each state
  - What happens on each user action
  - What data-testid or id selectors exist
  - What API calls it makes and what it shows after

---

## Application Overview

```
App name:     [Name]
Base URL:     http://localhost:3000
Auth method:  [Session / Token / Cookie]
Framework:    [React / Vue / Angular / Next.js / other]
Test user:    [email] / [password]
Admin user:   [email] / [password]  (if applicable)
```

---

## Screen 1 — [Screen Name e.g. Login Page]

```
URL:          /login
Access:       Public (no auth required)
Purpose:      [What this screen does]
```

### Components on this screen
- [Component 1 name]
- [Component 2 name]

### States

**Default state (page loads)**
```
What user sees:   [describe]
DOM elements:     [list key elements visible]
Selector:         [data-testid or id of key elements]
```

**State after [action]**
```
Trigger:          [what the user does]
What user sees:   [describe exactly]
DOM elements:     [what appears / disappears / changes]
Selector:         [data-testid or id]
URL after:        [does URL change?]
```

### User Actions and Expected Results

| # | Action | Input | Expected Result | Expected URL | Key Selector |
|---|--------|-------|----------------|-------------|-------------|
| 1 | [e.g. Submit form with valid credentials] | [exact values] | [redirect to /dashboard, show welcome toast] | /dashboard | [data-testid="submit-btn"] |
| 2 | [e.g. Submit with wrong password] | [exact values] | [error message "Invalid credentials" appears] | /login | [data-testid="error-msg"] |
| 3 | [e.g. Submit with empty email] | [blank email] | [validation error "Email required"] | /login | [data-testid="email-error"] |
| 4 | [e.g. Click "Forgot password"] | [click] | [navigate to /forgot-password] | /forgot-password | [data-testid="forgot-link"] |

### Error Messages (exact text)
```
Empty email:      "[exact error text]"
Invalid email:    "[exact error text]"
Wrong password:   "[exact error text]"
Account locked:   "[exact error text]"
Server error:     "[exact error text]"
```

### Loading States
```
Form submitting:  [describe — spinner? disabled button? skeleton?]
Selector:         [data-testid="submit-btn"][disabled]
```

---

## Screen 2 — [Screen Name e.g. Dashboard]

```
URL:          /dashboard
Access:       Authenticated users only
Redirect if not auth: /login
Purpose:      [What this screen does]
```

### User Actions and Expected Results

| # | Action | Input | Expected Result | Expected URL | Key Selector |
|---|--------|-------|----------------|-------------|-------------|
| 1 | | | | | |
| 2 | | | | | |

### Error Messages (exact text)
```
[state]: "[exact text]"
```

---

## Screen 3 — [Screen Name]

```
URL:
Access:
Purpose:
```

### User Actions and Expected Results

| # | Action | Input | Expected Result | Expected URL | Key Selector |
|---|--------|-------|----------------|-------------|-------------|
| 1 | | | | | |

---

## User Flows (End to End)

### Flow 1 — [e.g. New user completes KYC]

```
Step 1: User opens /login
Step 2: User enters credentials → clicks Login
        Expected: redirect to /dashboard
Step 3: User clicks "Start KYC" button
        Expected: navigate to /kyc/upload
Step 4: User uploads document
        Expected: progress bar → success state → "Continue" button appears
Step 5: User clicks Continue
        Expected: navigate to /kyc/review
Step 6: User confirms details → clicks Submit
        Expected: navigate to /kyc/complete, show "Verification submitted" message
```

### Flow 2 — [e.g. User sees error and recovers]

```
Step 1:
Step 2:
```

---

## Global Behaviors

### Navigation
```
Logo click:       navigate to [URL]
Back button:      [behavior]
Breadcrumbs:      [if applicable]
```

### Toast / Notification Messages (exact text)
```
Login success:    "[exact text]"
Save success:     "[exact text]"
Delete success:   "[exact text]"
Generic error:    "[exact text]"
Session expired:  "[exact text]"
```

### Auth behavior
```
Unauthenticated access to protected route:
  → redirect to /login
  → after login: redirect back to original URL? [Yes/No]

Session expiry:
  → [what happens — logout? refresh? show modal?]
```

### Responsive behavior
```
Mobile breakpoint:  [px value]
Tablet breakpoint:  [px value]
Key mobile changes: [e.g. sidebar collapses, nav becomes hamburger]
```

---

## Data-testid Reference

All selectors QA needs — extracted from codebase:

| Element | data-testid / id | Screen |
|---------|-----------------|--------|
| Login submit button | [data-testid="login-submit"] | /login |
| Error message | [data-testid="error-msg"] | /login |
| Email input | [data-testid="email-input"] | /login |
| Password input | [data-testid="password-input"] | /login |
| [add more] | | |

---

## Notes for QA

```
Known limitations:     [anything QA should know]
Test environment:      http://localhost:3000
Test user email:       [email]
Test user password:    [password]
API base URL:          http://localhost:8080
```
