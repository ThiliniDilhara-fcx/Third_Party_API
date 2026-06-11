// playwright.config.ts
// gSGS base Playwright config — copy to your project root
// Bug recorder: auto-captures video on failure + files Jira issue
//
// Env vars (add to .env — gitignored):
//   BASE_URL           = http://localhost:3000
//   TEST_TOKEN         = your-test-auth-token
//   JIRA_BASE_URL      = https://yourorg.atlassian.net
//   JIRA_EMAIL         = you@yourorg.com
//   JIRA_API_TOKEN     = your-atlassian-api-token (not password)
//   JIRA_PROJECT_KEY   = ENG   (your Jira project key)
//
// Get Jira API token: https://id.atlassian.com/manage-profile/security/api-tokens

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  // ── Test locations ────────────────────────────────────────────────────
  testDir:   './qa/tests',
  outputDir: './qa/test-results',

  // ── Execution ─────────────────────────────────────────────────────────
  fullyParallel: true,
  forbidOnly:    !!process.env.CI,
  retries:       process.env.CI ? 2 : 1,   // retry once locally, twice on CI
  workers:       process.env.CI ? 1 : undefined,

  // ── Reporters ─────────────────────────────────────────────────────────
  reporter: [
    ['html', { outputFolder: 'qa/reports/html', open: 'never' }],
    ['json', { outputFile: 'qa/reports/results.json' }],
    ['line'],
    // Bug recorder: captures video + files Jira issue on every failure
    // Remove the line below to disable
    ['~/.claude/skills/gsgs/scripts/bug-recorder.ts'],
  ],

  // ── Browser defaults ──────────────────────────────────────────────────
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',

    // Video: only retained when test fails — no disk bloat on passing tests
    video: 'retain-on-failure',

    // Screenshot on failure
    screenshot: 'only-on-failure',

    // Playwright trace for debugging (open with: npx playwright show-trace trace.zip)
    trace: 'retain-on-failure',

    // Default timeout per action
    actionTimeout: 10_000,
  },

  // ── Projects ──────────────────────────────────────────────────────────
  projects: [
    // API tests — no browser, just HTTP requests
    {
      name: 'api',
      testMatch: 'qa/tests/api/**/*.spec.ts',
      use: {
        // API tests don't need video
        video:      'off',
        screenshot: 'off',
      },
    },

    // E2E browser tests — Chromium
    {
      name: 'e2e',
      testMatch: 'qa/tests/e2e/**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        // Video + screenshot enabled via top-level use above
      },
    },

    // Mobile viewport check
    {
      name: 'mobile',
      testMatch: 'qa/tests/e2e/**/*.spec.ts',
      use: {
        ...devices['iPhone 14'],
        video: 'retain-on-failure',
      },
    },
  ],

  // ── Optional: start dev server before tests ───────────────────────────
  // webServer: {
  //   command:  'npm run dev',
  //   url:      'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
