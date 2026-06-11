#!/usr/bin/env bun
/**
 * gSGS QA — Targeted Retest
 *
 * Reruns only the tests related to specific bugs.
 * Tests must be tagged with bug IDs (e.g., test name contains "BUG-001").
 *
 * Usage:
 *   bun run scripts/retest.ts BUG-001 BUG-002
 *   bun run retest -- BUG-001
 *
 * Runs WITHOUT Claude Code.
 */

import { readFileSync, existsSync, readdirSync } from 'fs';
import { join, dirname } from 'path';

const bugs = process.argv.slice(2).filter(a => a.startsWith('BUG-'));

if (bugs.length === 0) {
  console.log('Usage: bun run scripts/retest.ts BUG-001 BUG-002');
  console.log('\nSearches all test files for tests tagged with the bug ID.');
  console.log('Tag tests like: trackResult("BUG-001", "description", ...)');
  process.exit(0);
}

console.log(`\nRetesting: ${bugs.join(', ')}\n`);

// Find all test files
const testsDir = join(dirname(import.meta.path), '..', 'tests');
const testFiles = readdirSync(testsDir).filter(f => f.endsWith('.test.ts'));

let found = 0;
let matched = 0;

for (const file of testFiles) {
  const filePath = join(testsDir, file);
  const content = readFileSync(filePath, 'utf-8');

  const matchedBugs = bugs.filter(bug => content.includes(bug));
  if (matchedBugs.length > 0) {
    console.log(`── ${file} (matches: ${matchedBugs.join(', ')}) ──`);
    found++;

    try {
      const mod = await import(filePath);
      if (typeof mod.default === 'function') {
        await mod.default();
      } else if (typeof mod.run === 'function') {
        await mod.run();
      }
      matched += matchedBugs.length;
    } catch (err: any) {
      console.log(`  \x1b[31m✗ Error: ${err.message}\x1b[0m`);
    }
  }
}

if (found === 0) {
  console.log('No test files contain these bug IDs.');
  console.log('Tag regression tests with bug IDs:');
  console.log('  trackResult("BUG-001", "Register creates user with all columns", ...)');
}

console.log(`\nDone. ${found} file(s) matched, ${matched} bug(s) retested.`);
