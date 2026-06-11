#!/usr/bin/env node
/**
 * Compares planned TC-IDs (counted in TEST_CASES.md) against executed test count
 * (test-results.json). Flags planned-but-not-executed gaps.
 */
const fs = require('fs');
const path = require('path');

const CASES = path.join(__dirname, '../TEST_CASES.md');
const RESULTS = path.join(__dirname, '../test-results.json');

if (!fs.existsSync(CASES)) { console.log('No TEST_CASES.md found.'); process.exit(0); }

const planned = [...new Set((fs.readFileSync(CASES, 'utf8').match(/TC-[A-Z]+-\d+/g) || []))];

let executed = 0;
if (fs.existsSync(RESULTS)) {
  executed = JSON.parse(fs.readFileSync(RESULTS, 'utf8')).numTotalTests || 0;
}

console.log('\nTest Coverage Check');
console.log('===================');
console.log(`Planned TC-IDs (TEST_CASES.md): ${planned.length}`);
console.log(`Executed tests (last run):      ${executed}`);
if (planned.length) {
  console.log(`Coverage:                       ${((executed / planned.length) * 100).toFixed(1)}%`);
}
if (executed < planned.length) {
  console.log(`\nWARNING: ${planned.length - executed} planned test(s) appear not to have executed.`);
  process.exit(1);
}
console.log('\nAll planned test cases have executions.');
