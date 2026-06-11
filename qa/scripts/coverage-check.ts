#!/usr/bin/env bun
/**
 * gSGS QA — Coverage Check
 *
 * Compares planned test cases (from TEST_CASES.md) against executed tests
 * (from qa/test-report.json). Catches missing tests before sign-off.
 *
 * Usage: bun run scripts/coverage-check.ts
 *
 * Runs WITHOUT Claude Code.
 */

import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';

const root = join(dirname(import.meta.path), '..');
const casesPath = join(root, 'TEST_CASES.md');
const reportPath = join(root, 'qa', 'test-report.json');

// Count planned test cases from TEST_CASES.md
let planned = 0;
if (existsSync(casesPath)) {
  const content = readFileSync(casesPath, 'utf-8');
  // Count lines matching test case ID patterns: TC-XXX, AUTH-XXX, QRY-XXX, etc.
  const matches = content.match(/[A-Z]+-\d{3}/g);
  if (matches) {
    planned = new Set(matches).size;
  }
} else {
  console.log('⚠ TEST_CASES.md not found — cannot count planned tests.');
}

// Count executed tests from report
let executed = 0;
if (existsSync(reportPath)) {
  const report = JSON.parse(readFileSync(reportPath, 'utf-8'));
  executed = report.total || 0;
} else {
  console.log('⚠ qa/test-report.json not found — run tests first: bun run test');
}

// Compare
console.log('\n  Test Coverage Check');
console.log('  ═══════════════════');
console.log(`  Planned (TEST_CASES.md):  ${planned}`);
console.log(`  Executed (test-report):   ${executed}`);

if (planned > 0) {
  const coverage = ((executed / planned) * 100).toFixed(1);
  console.log(`  Coverage:                ${coverage}%`);

  if (executed < planned) {
    const gap = planned - executed;
    console.log(`\n  \x1b[31m✗ ${gap} planned test(s) NOT executed.\x1b[0m`);
    console.log('  Review TEST_CASES.md for missing test implementations.');
    process.exit(1);
  } else {
    console.log(`\n  \x1b[32m✓ All planned tests have corresponding executions.\x1b[0m`);
  }
} else {
  console.log(`\n  ⚠ No planned test count available. Create TEST_CASES.md to track coverage.`);
}
