#!/usr/bin/env bun
/**
 * gSGS QA — Test Case Database Client
 *
 * Manages test cases in PostgreSQL. Every QA test MUST be tracked here.
 *
 * Usage:
 *   bun scripts/tc-db.ts init                    — create tables if not exist
 *   bun scripts/tc-db.ts add-scenario TS-AUTH "Authentication Flow"
 *   bun scripts/tc-db.ts add TC-AUTH-001 "Login valid" --scenario TS-AUTH --endpoint "POST /login" --steps "1. Send valid creds" --expected "200 + token"
 *   bun scripts/tc-db.ts update TC-AUTH-001 --status PASS --actual "200 + JWT returned" --comment "Verified"
 *   bun scripts/tc-db.ts fail TC-AUTH-002 --actual "500 Internal Server Error" --bug BUG-001 --comment "Server crash on empty email"
 *   bun scripts/tc-db.ts skip TC-AUTH-003 --comment "Rate limited, retry next window"
 *   bun scripts/tc-db.ts list                    — show all test cases
 *   bun scripts/tc-db.ts list --status FAIL      — show only failed
 *   bun scripts/tc-db.ts summary                 — show pass/fail/skip counts
 *   bun scripts/tc-db.ts start-run               — start a new test run
 *   bun scripts/tc-db.ts end-run RUN-xxx         — complete a test run
 *   bun scripts/tc-db.ts export                  — export to CSV
 *   bun scripts/tc-db.ts report                  — full results table (markdown)
 *
 * Env: DATABASE_URL=postgresql://admin:admin123@172.16.16.64:5432/test_management
 */

import { Client } from "pg";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

// Load .env if exists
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

let _initialized = false;

async function getClient(): Promise<Client> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  // Auto-init + migrate on first connection (idempotent — safe to re-run)
  if (!_initialized) {
    try {
      // Always run init — handles both fresh DB and schema upgrades
      await autoInit(client);
      _initialized = true;
    } catch (e: any) {
      console.warn("⚠ DB auto-init:", e.message);
      _initialized = true; // don't retry every call
    }
  }
  return client;
}

async function autoInit(client: Client) {
  // Try init.sql first (has CREATE IF NOT EXISTS + ALTER TABLE migrations)
  const sqlPath = join(__dirname, "../db/init.sql");
  if (existsSync(sqlPath)) {
    await client.query(readFileSync(sqlPath, "utf-8"));
    return;
  }
  // Fallback: inline schema if init.sql not found
  {
    // Inline schema if init.sql not found
    await client.query(`
      CREATE TABLE IF NOT EXISTS test_scenarios (
        id SERIAL PRIMARY KEY, scenario_id VARCHAR(50) UNIQUE NOT NULL,
        scenario TEXT NOT NULL, project VARCHAR(100), module VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS test_cases (
        id SERIAL PRIMARY KEY, scenario_id VARCHAR(50) NOT NULL,
        test_case_id VARCHAR(50) UNIQUE NOT NULL, test_case_title TEXT NOT NULL,
        preconditions TEXT, test_steps TEXT NOT NULL, expected_result TEXT NOT NULL,
        actual_result TEXT, status VARCHAR(20) DEFAULT 'TODO', comment TEXT,
        severity VARCHAR(10), priority VARCHAR(10), bug_id VARCHAR(50),
        endpoint VARCHAR(200), method VARCHAR(10), type VARCHAR(20) DEFAULT 'FUNCTIONAL',
        run_id VARCHAR(50), executed_at TIMESTAMP, executed_by VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS test_runs (
        id SERIAL PRIMARY KEY, run_id VARCHAR(50) UNIQUE NOT NULL,
        project VARCHAR(100), phase VARCHAR(20), total INTEGER DEFAULT 0,
        passed INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, skipped INTEGER DEFAULT 0,
        blocked INTEGER DEFAULT 0, duration_ms INTEGER, executed_by VARCHAR(100),
        started_at TIMESTAMP DEFAULT NOW(), completed_at TIMESTAMP
      );
    `);
  }
}

// ── Commands ────────────────────────────────────────────────────────────────

async function initDb() {
  const client = await getClient(); // auto-inits on first call
  try {
    // Force re-run init.sql even if tables exist (for schema updates)
    const sqlPath = join(__dirname, "../db/init.sql");
    if (existsSync(sqlPath)) {
      await client.query(readFileSync(sqlPath, "utf-8"));
    }
    console.log("✓ Database tables created/verified");

    // Show table counts
    const scenarios = await client.query("SELECT COUNT(*) FROM test_scenarios");
    const cases = await client.query("SELECT COUNT(*) FROM test_cases");
    const runs = await client.query("SELECT COUNT(*) FROM test_runs");
    console.log(`  Scenarios: ${scenarios.rows[0].count} | Cases: ${cases.rows[0].count} | Runs: ${runs.rows[0].count}`);
  } finally {
    await client.end();
  }
}

// autoInit handles table creation on first connection — no manual init needed

async function addScenario(scenarioId: string, scenario: string, project?: string, module?: string) {
  const client = await getClient();
  try {
    await client.query(
      `INSERT INTO test_scenarios (scenario_id, scenario, project, module)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (scenario_id) DO UPDATE SET scenario = $2, project = $3, module = $4`,
      [scenarioId, scenario, project || null, module || null]
    );
    console.log(`✓ Scenario ${scenarioId}: ${scenario}`);
  } finally {
    await client.end();
  }
}

async function addTestCase(args: Record<string, string>) {
  const client = await getClient();
  try {
    // Auto-create scenario if not exists
    const scenarioExists = await client.query(
      "SELECT 1 FROM test_scenarios WHERE scenario_id = $1", [args.scenario]
    );
    if (scenarioExists.rowCount === 0) {
      await client.query(
        "INSERT INTO test_scenarios (scenario_id, scenario) VALUES ($1, $2)",
        [args.scenario, args.scenario]
      );
    }

    await client.query(
      `INSERT INTO test_cases (test_case_id, scenario_id, test_case_title, preconditions, test_steps, expected_result, endpoint, method, type, severity, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (test_case_id) DO UPDATE SET
         test_case_title = $3, preconditions = $4, test_steps = $5,
         expected_result = $6, endpoint = $7, method = $8, type = $9,
         severity = $10, priority = $11`,
      [
        args.id, args.scenario, args.title, args.preconditions || null,
        args.steps, args.expected, args.endpoint || null, args.method || null,
        args.type || "FUNCTIONAL", args.severity || null, args.priority || null
      ]
    );
    console.log(`✓ ${args.id}: ${args.title}`);
  } finally {
    await client.end();
  }
}

async function updateTestCase(tcId: string, updates: Record<string, string>) {
  const client = await getClient();
  try {
    const setClauses: string[] = [];
    const values: any[] = [];
    let idx = 1;

    const allowedFields = ["status", "actual_result", "comment", "bug_id", "run_id", "executed_by"];
    for (const [key, val] of Object.entries(updates)) {
      const dbKey = key === "actual" ? "actual_result" : key === "bug" ? "bug_id" : key;
      if (allowedFields.includes(dbKey)) {
        setClauses.push(`${dbKey} = $${idx}`);
        values.push(val);
        idx++;
      }
    }

    if (updates.status && ["PASS", "FAIL", "SKIP", "BLOCKED", "PARTIAL"].includes(updates.status)) {
      setClauses.push(`executed_at = NOW()`);
    }

    if (setClauses.length === 0) {
      console.error("No valid fields to update");
      return;
    }

    values.push(tcId);
    await client.query(
      `UPDATE test_cases SET ${setClauses.join(", ")} WHERE test_case_id = $${idx}`,
      values
    );
    console.log(`✓ ${tcId} → ${updates.status || "updated"} ${updates.actual ? "| " + updates.actual.substring(0, 60) : ""}`);
  } finally {
    await client.end();
  }
}

async function listTestCases(filter?: Record<string, string>) {
  const client = await getClient();
  try {
    let query = `
      SELECT tc.test_case_id, ts.scenario_id, ts.scenario, tc.test_case_title,
             tc.status, tc.actual_result, tc.comment, tc.bug_id, tc.endpoint, tc.executed_at
      FROM test_cases tc
      JOIN test_scenarios ts ON tc.scenario_id = ts.scenario_id
    `;
    const conditions: string[] = [];
    const values: any[] = [];

    if (filter?.status) {
      conditions.push(`tc.status = $${values.length + 1}`);
      values.push(filter.status);
    }
    if (filter?.scenario) {
      conditions.push(`tc.scenario_id = $${values.length + 1}`);
      values.push(filter.scenario);
    }
    if (filter?.run) {
      conditions.push(`tc.run_id = $${values.length + 1}`);
      values.push(filter.run);
    }

    if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
    query += " ORDER BY tc.scenario_id, tc.test_case_id";

    const result = await client.query(query, values);

    // Print table
    const statusIcon: Record<string, string> = {
      PASS: "✅", FAIL: "❌", SKIP: "⏭", BLOCKED: "🚫", PARTIAL: "⚠️", TODO: "⬜"
    };

    console.log(`\n  #  │ TC ID          │ Scenario    │ Title                              │ Status  │ Actual Result`);
    console.log(`─────┼────────────────┼─────────────┼────────────────────────────────────┼─────────┼──────────────────────`);

    result.rows.forEach((row: any, i: number) => {
      const icon = statusIcon[row.status] || "⬜";
      const title = (row.test_case_title || "").substring(0, 34).padEnd(34);
      const actual = (row.actual_result || "-").substring(0, 20);
      console.log(
        `  ${String(i + 1).padStart(2)} │ ${row.test_case_id.padEnd(14)} │ ${row.scenario_id.padEnd(11)} │ ${title} │ ${icon} ${row.status.padEnd(5)} │ ${actual}`
      );
    });

    console.log(`\n  Total: ${result.rowCount} test cases`);
  } finally {
    await client.end();
  }
}

async function summary() {
  const client = await getClient();
  try {
    const result = await client.query(`
      SELECT status, COUNT(*) as count FROM test_cases GROUP BY status ORDER BY status
    `);
    const total = result.rows.reduce((sum: number, r: any) => sum + parseInt(r.count), 0);

    console.log(`\n══════════════════════════════════════`);
    console.log(`     Test Case Summary`);
    console.log(`══════════════════════════════════════`);
    for (const row of result.rows) {
      const icon: Record<string, string> = {
        PASS: "✅", FAIL: "❌", SKIP: "⏭", BLOCKED: "🚫", PARTIAL: "⚠️", TODO: "⬜"
      };
      console.log(`  ${icon[row.status] || "  "} ${row.status.padEnd(10)} ${row.count}`);
    }
    console.log(`──────────────────────────────────────`);
    console.log(`     Total:       ${total}`);

    const passed = result.rows.find((r: any) => r.status === "PASS");
    if (passed && total > 0) {
      console.log(`     Pass rate:   ${((parseInt(passed.count) / total) * 100).toFixed(1)}%`);
    }
    console.log(`══════════════════════════════════════\n`);
  } finally {
    await client.end();
  }
}

async function startRun(project?: string, phase?: string) {
  const client = await getClient();
  try {
    const runId = `RUN-${new Date().toISOString().replace(/[-:T]/g, "").substring(0, 14)}`;
    await client.query(
      `INSERT INTO test_runs (run_id, project, phase) VALUES ($1, $2, $3)`,
      [runId, project || null, phase || null]
    );
    console.log(`✓ Test run started: ${runId}`);
    console.log(`  Use: bun scripts/tc-db.ts update TC-XXX --status PASS --run ${runId}`);
    return runId;
  } finally {
    await client.end();
  }
}

async function endRun(runId: string) {
  const client = await getClient();
  try {
    const stats = await client.query(`
      SELECT status, COUNT(*) as count FROM test_cases WHERE run_id = $1 GROUP BY status
    `, [runId]);

    let total = 0, passed = 0, failed = 0, skipped = 0, blocked = 0;
    for (const row of stats.rows) {
      const c = parseInt(row.count);
      total += c;
      if (row.status === "PASS") passed = c;
      if (row.status === "FAIL") failed = c;
      if (row.status === "SKIP") skipped = c;
      if (row.status === "BLOCKED") blocked = c;
    }

    await client.query(
      `UPDATE test_runs SET completed_at = NOW(), total = $1, passed = $2, failed = $3, skipped = $4, blocked = $5 WHERE run_id = $6`,
      [total, passed, failed, skipped, blocked, runId]
    );
    console.log(`✓ Run ${runId} completed: ${passed}/${total} passed, ${failed} failed, ${skipped} skipped`);
  } finally {
    await client.end();
  }
}

async function exportCsv() {
  const client = await getClient();
  try {
    const result = await client.query(`
      SELECT ts.scenario_id, ts.scenario, tc.test_case_id, tc.test_case_title,
             tc.preconditions, tc.test_steps, tc.expected_result, tc.actual_result,
             tc.status, tc.comment, tc.bug_id, tc.endpoint, tc.executed_at
      FROM test_cases tc
      JOIN test_scenarios ts ON tc.scenario_id = ts.scenario_id
      ORDER BY ts.scenario_id, tc.test_case_id
    `);

    const header = "Test Scenario ID,Test Scenario,Test Case ID,Test Case Title,Preconditions,Test Steps,Expected Result,Actual Result,Status,Comment";
    const rows = result.rows.map((r: any) =>
      [r.scenario_id, r.scenario, r.test_case_id, r.test_case_title, r.preconditions, r.test_steps, r.expected_result, r.actual_result, r.status, r.comment]
        .map(v => `"${(v || "").replace(/"/g, '""')}"`)
        .join(",")
    );

    const csv = [header, ...rows].join("\n");
    const outPath = join(process.cwd(), "qa", "test-cases-export.csv");
    Bun.write(outPath, csv);
    console.log(`✓ Exported ${result.rowCount} test cases → ${outPath}`);
  } finally {
    await client.end();
  }
}

async function report() {
  const client = await getClient();
  try {
    const scenarios = await client.query(`
      SELECT ts.scenario_id, ts.scenario,
             COUNT(*) as total,
             SUM(CASE WHEN tc.status = 'PASS' THEN 1 ELSE 0 END) as passed,
             SUM(CASE WHEN tc.status = 'FAIL' THEN 1 ELSE 0 END) as failed,
             SUM(CASE WHEN tc.status = 'SKIP' THEN 1 ELSE 0 END) as skipped,
             SUM(CASE WHEN tc.status = 'TODO' THEN 1 ELSE 0 END) as todo
      FROM test_cases tc
      JOIN test_scenarios ts ON tc.scenario_id = ts.scenario_id
      GROUP BY ts.scenario_id, ts.scenario
      ORDER BY ts.scenario_id
    `);

    console.log(`\n══════════════════════════════════════════════════════════════════════`);
    console.log(`                    Test Case Report`);
    console.log(`══════════════════════════════════════════════════════════════════════`);
    console.log(`  Scenario ID  │ Scenario                │ Total │ ✅    │ ❌    │ ⏭`);
    console.log(`───────────────┼─────────────────────────┼───────┼───────┼───────┼──────`);

    let grandTotal = 0, grandPass = 0, grandFail = 0;
    for (const s of scenarios.rows) {
      grandTotal += parseInt(s.total);
      grandPass += parseInt(s.passed);
      grandFail += parseInt(s.failed);
      console.log(
        `  ${s.scenario_id.padEnd(13)} │ ${s.scenario.substring(0, 23).padEnd(23)} │ ${String(s.total).padStart(5)} │ ${String(s.passed).padStart(5)} │ ${String(s.failed).padStart(5)} │ ${String(s.skipped).padStart(5)}`
      );
    }

    console.log(`───────────────┼─────────────────────────┼───────┼───────┼───────┼──────`);
    console.log(`  TOTAL        │                         │ ${String(grandTotal).padStart(5)} │ ${String(grandPass).padStart(5)} │ ${String(grandFail).padStart(5)} │`);
    console.log(`══════════════════════════════════════════════════════════════════════`);

    // Show failed test cases detail
    const failed = await client.query(`
      SELECT tc.test_case_id, tc.test_case_title, tc.actual_result, tc.comment, tc.bug_id
      FROM test_cases tc WHERE tc.status = 'FAIL' ORDER BY tc.test_case_id
    `);

    if (failed.rowCount && failed.rowCount > 0) {
      console.log(`\n  ❌ Failed Test Cases:`);
      for (const f of failed.rows) {
        console.log(`    ${f.test_case_id}: ${f.test_case_title}`);
        console.log(`      Actual: ${f.actual_result || "not recorded"}`);
        if (f.bug_id) console.log(`      Bug: ${f.bug_id}`);
        if (f.comment) console.log(`      Note: ${f.comment}`);
      }
    }

    console.log("");
  } finally {
    await client.end();
  }
}

// ── CLI Parser ──────────────────────────────────────────────────────────────

function parseArgs(args: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      const key = args[i].replace("--", "");
      result[key] = args[i + 1] || "";
      i++;
    }
  }
  return result;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);

  switch (cmd) {
    case "init":
      await initDb();
      break;

    case "add-scenario": {
      const [sId, sName] = rest;
      if (!sId || !sName) { console.error("Usage: add-scenario TS-AUTH \"Auth Flow\""); break; }
      const opts = parseArgs(rest.slice(2));
      await addScenario(sId, sName, opts.project, opts.module);
      break;
    }

    case "add": {
      const tcId = rest[0];
      const title = rest[1];
      if (!tcId || !title) { console.error("Usage: add TC-AUTH-001 \"Login\" --scenario TS-AUTH --steps \"...\" --expected \"...\""); break; }
      const opts = parseArgs(rest.slice(2));
      await addTestCase({ id: tcId, title, ...opts });
      break;
    }

    case "update": {
      const tcId = rest[0];
      if (!tcId) { console.error("Usage: update TC-AUTH-001 --status PASS --actual \"200 OK\""); break; }
      const opts = parseArgs(rest.slice(1));
      await updateTestCase(tcId, opts);
      break;
    }

    case "pass": {
      const tcId = rest[0];
      const opts = parseArgs(rest.slice(1));
      await updateTestCase(tcId, { status: "PASS", ...opts });
      break;
    }

    case "fail": {
      const tcId = rest[0];
      const opts = parseArgs(rest.slice(1));
      await updateTestCase(tcId, { status: "FAIL", ...opts });
      break;
    }

    case "skip": {
      const tcId = rest[0];
      const opts = parseArgs(rest.slice(1));
      await updateTestCase(tcId, { status: "SKIP", ...opts });
      break;
    }

    case "list": {
      const opts = parseArgs(rest);
      await listTestCases(opts);
      break;
    }

    case "summary":
      await summary();
      break;

    case "start-run": {
      const opts = parseArgs(rest);
      await startRun(opts.project, opts.phase);
      break;
    }

    case "end-run": {
      const runId = rest[0];
      if (!runId) { console.error("Usage: end-run RUN-xxx"); break; }
      await endRun(runId);
      break;
    }

    case "export":
      await exportCsv();
      break;

    case "report":
      await report();
      break;

    default:
      console.log(`
gSGS Test Case DB — Commands:

  init                              Create tables
  add-scenario TS-AUTH "Auth Flow"  Add test scenario
  add TC-AUTH-001 "Title" [opts]    Add test case
  update TC-AUTH-001 --status PASS  Update test case
  pass TC-AUTH-001 --actual "OK"    Mark passed
  fail TC-AUTH-001 --actual "500"   Mark failed
  skip TC-AUTH-001 --comment "why"  Mark skipped
  list [--status FAIL]              List test cases
  summary                           Pass/fail counts
  start-run [--project X]           Start test run
  end-run RUN-xxx                   Complete test run
  export                            Export CSV
  report                            Full report table

Env: DATABASE_URL or TC_DATABASE_URL
Default: postgresql://admin:admin123@172.16.16.64:5432/test_management
      `);
  }
}

main().catch(e => { console.error("DB Error:", e.message); process.exit(1); });
