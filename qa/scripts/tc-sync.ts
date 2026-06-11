#!/usr/bin/env bun
/**
 * gSGS QA — Test Case Sync
 *
 * Reads test results (Playwright JSON / bugs.json) and syncs to PostgreSQL.
 * Run after every test execution to keep the DB up to date.
 *
 * Usage:
 *   bun scripts/tc-sync.ts                     — sync from test-results.json + bugs.json
 *   bun scripts/tc-sync.ts --from-bugs         — sync only from bugs.json
 *   bun scripts/tc-sync.ts --from-results      — sync only from test-results.json
 */

import { Client } from "pg";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const QA_DIR = join(process.cwd(), "qa");

// Load env
const envFile = join(process.cwd(), ".env.test");
if (existsSync(envFile)) {
  const envContent = readFileSync(envFile, "utf-8");
  for (const line of envContent.split("\n")) {
    const [key, ...vals] = line.split("=");
    if (key && !key.startsWith("#")) {
      process.env[key.trim()] = vals.join("=").trim().replace(/^["']|["']$/g, "");
    }
  }
}

const DATABASE_URL = process.env.DATABASE_URL || process.env.TC_DATABASE_URL
  || "postgresql://admin:admin123@172.16.16.64:5432/test_management";

async function ensureTables(client: Client) {
  const check = await client.query("SELECT to_regclass('public.test_cases')");
  if (!check.rows[0].to_regclass) {
    const sqlPath = join(QA_DIR, "db", "init.sql");
    if (existsSync(sqlPath)) {
      await client.query(readFileSync(sqlPath, "utf-8"));
    }
    console.log("  ✓ DB auto-initialized (tables created)");
  }
}

async function syncFromResults() {
  const resultsPath = join(QA_DIR, "test-results.json");
  if (!existsSync(resultsPath)) {
    console.log("  ⚠ No test-results.json found — run tests first");
    return;
  }

  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  await ensureTables(client);

  try {
    const results = JSON.parse(readFileSync(resultsPath, "utf-8"));
    let synced = 0;

    // Playwright JSON format
    const suites = results.suites || results.testResults || [];
    for (const suite of suites) {
      const tests = suite.specs || suite.testResults || suite.tests || [];
      for (const test of tests) {
        const testName = test.title || test.fullName || test.name || "";
        // Extract TC-ID from test name
        const tcMatch = testName.match(/TC-[A-Z]+-\d+[a-z]?/);
        if (!tcMatch) continue;

        const tcId = tcMatch[0];
        const status = test.ok === true || test.status === "passed" ? "PASS"
          : test.ok === false || test.status === "failed" ? "FAIL"
          : test.status === "skipped" ? "SKIP" : "TODO";

        const actualResult = status === "FAIL"
          ? (test.failureMessages?.[0]?.split("\n")[0] || test.error?.message || "Failed")
          : status === "PASS" ? "Passed" : null;

        // Update if exists
        const existing = await client.query(
          "SELECT 1 FROM test_cases WHERE test_case_id = $1", [tcId]
        );

        if (existing.rowCount && existing.rowCount > 0) {
          await client.query(
            `UPDATE test_cases SET status = $1, actual_result = $2, executed_at = NOW() WHERE test_case_id = $3`,
            [status, actualResult, tcId]
          );
          synced++;
        }
      }
    }

    console.log(`  ✓ Synced ${synced} test results → DB`);
  } finally {
    await client.end();
  }
}

async function syncFromBugs() {
  const bugsPath = join(QA_DIR, "bugs.json");
  if (!existsSync(bugsPath)) {
    console.log("  ⚠ No bugs.json found");
    return;
  }

  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  await ensureTables(client);

  try {
    const bugsData = JSON.parse(readFileSync(bugsPath, "utf-8"));
    const bugs = Array.isArray(bugsData) ? bugsData : bugsData.bugs || [];
    let synced = 0;

    for (const bug of bugs) {
      if (!bug.tc_id) continue;

      await client.query(
        `UPDATE test_cases SET
          status = 'FAIL',
          actual_result = $1,
          bug_id = $2,
          comment = $3,
          executed_at = NOW()
         WHERE test_case_id = $4`,
        [
          bug.actual || bug.plain_summary || bug.title,
          bug.id || bug.jira_key,
          bug.comment || bug.business_impact || null,
          bug.tc_id
        ]
      );
      synced++;
    }

    console.log(`  ✓ Synced ${synced} bugs → DB (marked as FAIL)`);
  } finally {
    await client.end();
  }
}

async function main() {
  const mode = process.argv[2];

  console.log("\n── Test Case DB Sync ──");

  if (!mode || mode === "--from-results") {
    await syncFromResults();
  }
  if (!mode || mode === "--from-bugs") {
    await syncFromBugs();
  }

  console.log("── Sync complete ──\n");
}

main().catch(e => { console.error("Sync Error:", e.message); process.exit(1); });
