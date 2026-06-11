#!/usr/bin/env node
/**
 * Reads test-results.json (jest --json) and refreshes the Summary + Failing Tests
 * sections of BUG_REPORT.md. Does NOT invent bug entries — only reports failures
 * the QA engineer then triages into BUG-NNN entries by hand.
 */
const fs = require('fs');
const path = require('path');

const RESULTS = path.join(__dirname, '../test-results.json');
const REPORT = path.join(__dirname, '../BUG_REPORT.md');

if (!fs.existsSync(RESULTS)) {
  console.log('No test-results.json — run `npm run test:report` first.');
  process.exit(0);
}

const r = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
const total = r.numTotalTests, pass = r.numPassedTests, fail = r.numFailedTests;
const failures = (r.testResults || []).flatMap(s =>
  (s.testResults || [])
    .filter(t => t.status === 'failed')
    .map(t => ({ name: t.fullName, msg: (t.failureMessages || [])[0] || '' })));

const date = new Date().toISOString().split('T')[0];
let md = `# Bug Report\n\n`;
md += `| Field | Value |\n|-------|-------|\n`;
md += `| Project | Third-Party-API |\n`;
md += `| Version | proration release (2026-05-25) |\n`;
md += `| QA Engineer | thilini@futurecx.com |\n`;
md += `| Environment | https://sw.api.test.bethelnet.au/api/v1/third-party |\n`;
md += `| Last run | ${date} |\n\n---\n\n`;

md += `## Test Run Summary\n\n`;
md += `| Metric | Count |\n|--------|-------|\n`;
md += `| Total tests | ${total} |\n| Passed | ${pass} |\n| Failed | ${fail} |\n`;
md += `| Pass rate | ${total ? ((pass / total) * 100).toFixed(1) : '0'}% |\n\n---\n\n`;

md += `## Severity Guide\n\n`;
md += `- **S1 Critical:** auth bypass, data loss, crash\n`;
md += `- **S2 High:** major feature broken, no workaround\n`;
md += `- **S3 Medium:** wrong behaviour, workaround exists\n`;
md += `- **S4 Low:** cosmetic / minor\n\n---\n\n`;

md += `## Failing Tests (triage into BUG-NNN below)\n\n`;
if (failures.length === 0) {
  md += `_No failing tests in the last run._\n\n`;
} else {
  failures.forEach((f, i) => {
    const firstLine = f.msg.split('\n').find(l => l.trim()) || '';
    md += `### ${i + 1}. ${f.name}\n\n\`\`\`\n${firstLine.trim()}\n\`\`\`\n\n`;
  });
}

md += `---\n\n## Bugs\n\n`;
md += `<!-- Triage failing tests above into entries here. Cross-reference the TC-ID. -->\n`;
md += `<!-- ### BUG-001: <title> (S2)\n`;
md += `     - Test Case: TC-XXX-NNN\n`;
md += `     - Endpoint: METHOD /path\n`;
md += `     - Expected: ...\n`;
md += `     - Actual: ... (paste exact response + X-Correlation-ID)\n`;
md += `     - Status: OPEN -->\n\n`;
md += `_No bugs triaged yet._\n\n---\n\n`;

md += `## QA Sign-Off\n\n`;
md += `- [ ] All S1/S2 bugs VERIFIED fixed\n`;
md += `- [ ] Deferred bugs approved by PM\n`;
md += `- [ ] Pass rate >= 90%\n`;

fs.writeFileSync(REPORT, md);
console.log(`BUG_REPORT.md updated: ${pass}/${total} passing, ${fail} failing.`);
