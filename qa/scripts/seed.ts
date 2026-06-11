#!/usr/bin/env bun
/**
 * gSGS QA — Test Data Seed Script
 *
 * Idempotent — safe to run multiple times.
 * Creates fixture accounts needed for test suite.
 * Customize the FIXTURES array for your project.
 *
 * Usage: bun run scripts/seed.ts
 *
 * Runs WITHOUT Claude Code.
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

// ─── Customize these for your project ───
const FIXTURES = [
  {
    name: 'admin',
    register: { email: 'admin@test.lk', password: 'Admin123!', role: 'admin' },
    login: { email: 'admin@test.lk', password: 'Admin123!' },
  },
  {
    name: 'user1',
    register: { email: 'user1@test.lk', password: 'User1234!' },
    login: { email: 'user1@test.lk', password: 'User1234!' },
  },
  {
    name: 'user2',
    register: { email: 'user2@test.lk', password: 'User1234!' },
    login: { email: 'user2@test.lk', password: 'User1234!' },
  },
];

// ─── Seed Logic ───
async function post(path: string, body: any): Promise<{ status: number; body: any }> {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch (err: any) {
    return { status: 0, body: { error: err.message } };
  }
}

async function seed() {
  console.log(`\nSeeding test data at ${BASE_URL}...\n`);

  // Check server is up
  try {
    const health = await fetch(`${BASE_URL}/healthz`);
    if (!health.ok) {
      console.log('✗ Server not healthy. Start services first: docker compose up -d');
      process.exit(1);
    }
  } catch {
    console.log('✗ Cannot reach server. Start services first: docker compose up -d');
    process.exit(1);
  }

  for (const fixture of FIXTURES) {
    // Try login first — if it works, user already exists
    const loginRes = await post('/api/v1/login', fixture.login);
    if (loginRes.status === 200) {
      console.log(`  ✓ ${fixture.name}: already exists — skipped`);
      continue;
    }

    // Register
    const regRes = await post('/api/v1/register', fixture.register);
    if (regRes.status === 201 || regRes.status === 200) {
      console.log(`  ✓ ${fixture.name}: created`);
    } else if (regRes.status === 409) {
      console.log(`  ✓ ${fixture.name}: already exists (409)`);
    } else {
      console.log(`  ✗ ${fixture.name}: FAILED (${regRes.status}) — ${JSON.stringify(regRes.body)}`);
    }
  }

  console.log('\nSeed complete.\n');
}

seed().catch(err => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
