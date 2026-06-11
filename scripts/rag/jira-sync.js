#!/usr/bin/env node
/**
 * jira-sync.js — sync qa/bugs.json to Jira.
 *
 * bugs.json is the source of truth; Jira is a rendered view. Each bug that has
 * no jira_key is CREATED in Jira (issue type "Bug") and the returned key is
 * written back into bugs.json. Bugs that already have a jira_key are UPDATED
 * (summary, description, priority, labels) so re-running is idempotent.
 *
 * Credentials come from .env (loaded manually — no dependency on dotenv):
 *   JIRA_HOST, JIRA_EMAIL, JIRA_TOKEN, JIRA_PROJECT
 *
 * Usage:
 *   node scripts/rag/jira-sync.js              sync all bugs
 *   node scripts/rag/jira-sync.js --bug BUG-001  sync a single bug
 *   node scripts/rag/jira-sync.js --dry-run    preview, create/update nothing
 *   node scripts/rag/jira-sync.js --export     write qa/bugs-jira-import.csv
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const BUGS_PATH = path.join(ROOT, 'qa', 'bugs.json');
const ENV_PATH = path.join(ROOT, '.env');

// ── tiny .env loader ────────────────────────────────────────────────────────
function loadEnv(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const fileEnv = loadEnv(ENV_PATH);
const cfg = {
  host: process.env.JIRA_HOST || fileEnv.JIRA_HOST,
  email: process.env.JIRA_EMAIL || fileEnv.JIRA_EMAIL,
  token: process.env.JIRA_TOKEN || fileEnv.JIRA_TOKEN,
  project: process.env.JIRA_PROJECT || fileEnv.JIRA_PROJECT,
};

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const EXPORT = args.includes('--export');
const onlyBugIdx = args.indexOf('--bug');
const ONLY_BUG = onlyBugIdx !== -1 ? args[onlyBugIdx + 1] : null;

// severity → priority / story points / due-date offset
const SEV = {
  S1: { priority: 'Highest', points: 5, dueDays: 1 },
  S2: { priority: 'High', points: 3, dueDays: 3 },
  S3: { priority: 'Medium', points: 2, dueDays: 7 },
  S4: { priority: 'Low', points: 1, dueDays: 14 },
};

function authHeader() {
  return 'Basic ' + Buffer.from(`${cfg.email}:${cfg.token}`).toString('base64');
}

// ADF (Atlassian Document Format) description body
function adf(bug) {
  const line = (label, value) => ({
    type: 'paragraph',
    content: [
      { type: 'text', text: `${label}: `, marks: [{ type: 'strong' }] },
      { type: 'text', text: String(value || '—') },
    ],
  });
  return {
    type: 'doc',
    version: 1,
    content: [
      line('Test Case', bug.tc_id),
      line('Endpoint', bug.endpoint),
      line('Severity', bug.severity),
      line('Expected', bug.expected),
      line('Actual', bug.actual),
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Steps to reproduce:', marks: [{ type: 'strong' }] }],
      },
      { type: 'codeBlock', attrs: {}, content: [{ type: 'text', text: bug.steps || '—' }] },
      line('Reporter', bug.reporter),
      line('Reported', bug.reported),
    ],
  };
}

function payloadFor(bug) {
  const sev = SEV[bug.severity] || SEV.S3;
  const fields = {
    project: { key: cfg.project },
    issuetype: { name: 'Bug' },
    summary: `[${bug.id}] ${bug.title}`,
    description: adf(bug),
    labels: bug.labels || [],
  };
  // Priority + assignee are best-effort; some Jira screens reject them.
  if (sev.priority) fields.priority = { name: sev.priority };
  if (bug.assignee_account_id) fields.assignee = { accountId: bug.assignee_account_id };
  return { fields };
}

async function jira(method, urlPath, body) {
  const res = await fetch(`https://${cfg.host}${urlPath}`, {
    method,
    headers: {
      Authorization: authHeader(),
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

function exportCsv(data) {
  const rows = [['id', 'summary', 'severity', 'priority', 'status', 'tc_id', 'endpoint', 'labels', 'jira_key']];
  for (const b of data.bugs) {
    rows.push([
      b.id, b.title, b.severity, (SEV[b.severity] || {}).priority || '', b.status,
      b.tc_id, b.endpoint, (b.labels || []).join('|'), b.jira_key || '',
    ]);
  }
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const out = path.join(ROOT, 'qa', 'bugs-jira-import.csv');
  fs.writeFileSync(out, csv);
  console.log(`Exported ${data.bugs.length} bugs → ${out}`);
}

async function main() {
  if (!fs.existsSync(BUGS_PATH)) {
    console.error(`No bugs file at ${BUGS_PATH}`);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(BUGS_PATH, 'utf8'));

  if (EXPORT) { exportCsv(data); return; }

  for (const k of ['host', 'email', 'token', 'project']) {
    if (!cfg[k]) { console.error(`Missing JIRA_${k.toUpperCase()} in .env`); process.exit(1); }
  }

  console.log(`Jira: ${cfg.host} | project ${cfg.project} | ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);

  let bugs = data.bugs;
  if (ONLY_BUG) bugs = bugs.filter(b => b.id === ONLY_BUG);
  if (!bugs.length) { console.error(`No bug matched ${ONLY_BUG || '(any)'}`); process.exit(1); }

  let created = 0, updated = 0;
  for (const bug of bugs) {
    const payload = payloadFor(bug);
    if (DRY_RUN) {
      console.log(`\n[DRY] ${bug.jira_key ? 'UPDATE ' + bug.jira_key : 'CREATE'} — ${payload.fields.summary}`);
      console.log(JSON.stringify(payload.fields, null, 2));
      continue;
    }
    if (bug.jira_key) {
      const r = await jira('PUT', `/rest/api/3/issue/${bug.jira_key}`, payload);
      if (r.ok) { console.log(`✓ updated ${bug.jira_key} (${bug.id})`); updated++; }
      else console.error(`✗ update ${bug.jira_key} failed [${r.status}]: ${JSON.stringify(r.json)}`);
    } else {
      const r = await jira('POST', '/rest/api/3/issue', payload);
      if (r.ok && r.json.key) {
        bug.jira_key = r.json.key;
        console.log(`✓ created ${r.json.key} (${bug.id}) — https://${cfg.host}/browse/${r.json.key}`);
        created++;
      } else {
        console.error(`✗ create ${bug.id} failed [${r.status}]: ${JSON.stringify(r.json)}`);
      }
    }
  }

  if (!DRY_RUN) {
    fs.writeFileSync(BUGS_PATH, JSON.stringify(data, null, 2) + '\n');
    console.log(`\nDone. created=${created} updated=${updated}. jira_key written back to bugs.json`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
