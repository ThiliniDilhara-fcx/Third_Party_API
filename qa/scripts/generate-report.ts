#!/usr/bin/env bun
/**
 * gSGS QA — Bug Report Generator
 *
 * Reads qa/test-report.json and generates/updates qa/BUG_REPORT.md
 * Single source of truth for bugs — no manual multi-file updates.
 *
 * Usage: bun run scripts/generate-report.ts
 *
 * Runs WITHOUT Claude Code.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';

const root = join(dirname(import.meta.path), '..');
const reportPath = join(root, 'qa', 'test-report.json');
const bugReportPath = join(root, 'qa', 'BUG_REPORT.md');

if (!existsSync(reportPath)) {
  console.log('No test-report.json found. Run tests first: bun run test');
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, 'utf-8'));
const failed = report.results?.filter((r: any) => !r.passed) || [];
const passed = report.results?.filter((r: any) => r.passed) || [];

let md = `# Bug Report\n\n`;
md += `**Generated:** ${new Date().toISOString().split('T')[0]}\n`;
md += `**Source:** qa/test-report.json (auto-generated — do not edit manually)\n\n`;

md += `## Summary\n\n`;
md += `| Metric | Count |\n`;
md += `|--------|-------|\n`;
md += `| Total tests | ${report.total} |\n`;
md += `| Passed | ${passed.length} (${report.total > 0 ? ((passed.length / report.total) * 100).toFixed(1) : 0}%) |\n`;
md += `| Failed | ${failed.length} |\n`;
md += `| Duration | ${report.duration} |\n\n`;

if (failed.length > 0) {
  md += `## Failing Tests\n\n`;
  md += `| # | Test ID | Test Name | HTTP Status | Error |\n`;
  md += `|---|---------|-----------|-------------|-------|\n`;
  failed.forEach((t: any, i: number) => {
    const error = (t.error || 'Unknown error').replace(/\|/g, '\\|').slice(0, 80);
    md += `| ${i + 1} | ${t.id} | ${t.name} | ${t.status || '—'} | ${error} |\n`;
  });
  md += '\n';

  // Detailed entries
  md += `## Bug Details\n\n`;
  failed.forEach((t: any, i: number) => {
    md += `### BUG-${String(i + 1).padStart(3, '0')}: ${t.name}\n`;
    md += `- **Test ID:** ${t.id}\n`;
    md += `- **HTTP Status:** ${t.status || 'N/A'}\n`;
    md += `- **Error:** ${t.error || 'Test assertion failed'}\n`;
    md += `- **Status:** OPEN\n\n`;
  });
} else {
  md += `## All Tests Passing\n\n`;
  md += `No bugs found. All ${report.total} tests passed.\n`;
}

writeFileSync(bugReportPath, md);
console.log(`Bug report updated: qa/BUG_REPORT.md`);
console.log(`  ${passed.length}/${report.total} passing, ${failed.length} bugs`);
