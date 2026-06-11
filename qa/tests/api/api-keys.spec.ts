import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode, listLength } from '../helpers/response-normalizer';
import { isUuid, isTpkPrefix, runId, randomNonce } from '../helpers/generators';

/**
 * API keys. Require JWT + ZKP setup + an effective subscription (active OR
 * cancelled-in-grace-fixed). Keys are prefixed tpk_ and the secret is shown
 * ONCE. We create → list → regenerate → revoke, then clean up via session.
 */
describe('API keys', () => {
  let createdKeyId: string | undefined;
  let activeKeyId: string | undefined; // tracks the live key id across regenerate (revoke-and-replace)

  beforeAll(async () => {
    await session.assertJwtAlive();
  });

  describe('POST /api-keys', () => {
    test('TC-KEY-001 unauthorized — no JWT returns 401 AUTH_REQUIRED', async () => {
      const res = await api.post('/api-keys', { name: 'x' });
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });

    test('TC-KEY-002 happy path — creates a key and returns the tpk_ secret ONCE', async () => {
      const res = await api.post('/api-keys', { name: `qa-${runId()}` }, { jwt: session.jwt });
      // 403 paths are valid signals about gating — surface them clearly.
      if (res.status === 403) {
        expect(['ZKP_SETUP_REQUIRED', 'ACTIVE_SUBSCRIPTION_REQUIRED']).toContain(getErrorCode(res));
        // eslint-disable-next-line no-console
        console.warn(`TC-KEY-002: key creation gated (${getErrorCode(res)}). File tests will be blocked.`);
        return;
      }
      expect(res.status).toBe(201);
      expect(isUuid(res.body.id)).toBe(true);
      expect(isTpkPrefix(res.body.prefix)).toBe(true);
      expect(isTpkPrefix(res.body.secret)).toBe(true);
      expect(res.body.status).toBe('active');
      expect(res.body.warning).toMatch(/not be shown again/i);
      createdKeyId = res.body.id;
      session.trackMintedKey(res.body.id);
    });
  });

  describe('GET /api-keys', () => {
    test('TC-KEY-003 happy path — lists keys (no secret leaked)', async () => {
      const res = await api.get('/api-keys', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.keys)).toBe(true);
      for (const k of res.body.keys) {
        expect(k).not.toHaveProperty('secret'); // secrets never re-listed
        expect(isTpkPrefix(k.prefix)).toBe(true);
      }
    });

    test('TC-KEY-004 unauthorized — no JWT returns 401', async () => {
      const res = await api.get('/api-keys');
      expect(res.status).toBe(401);
    });

    test('TC-KEY-005 — created key appears in the list', async () => {
      if (!createdKeyId) return; // creation was gated
      const res = await api.get('/api-keys', { jwt: session.jwt });
      const ids = (res.body.keys || []).map((k: any) => k.id);
      expect(ids).toContain(createdKeyId);
    });
  });

  describe('POST /api-keys/:id/regenerate', () => {
    test('TC-KEY-006 happy path — revoke-and-replace: new active key, old one revoked', async () => {
      if (!createdKeyId) return;
      const res = await api.post(`/api-keys/${createdKeyId}/regenerate`, {}, { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(isTpkPrefix(res.body.secret)).toBe(true);
      // Regenerate is revoke-and-replace: a NEW active key id is returned
      // ("same shape as POST /api-keys"), and the old row is soft-revoked.
      expect(res.body.id).not.toBe(createdKeyId);
      expect(res.body.status).toBe('active');

      const list = await api.get('/api-keys', { jwt: session.jwt });
      const keys = list.body.keys || [];
      const oldRow = keys.find((k: any) => k.id === createdKeyId);
      const newRow = keys.find((k: any) => k.id === res.body.id);
      expect(oldRow?.status).toBe('revoked');   // old key cleanly revoked (with revokedAt)
      expect(newRow?.status).toBe('active');     // new key is the live one

      session.trackMintedKey(res.body.id);
      activeKeyId = res.body.id;                 // the live key going forward
    });

    test('TC-KEY-007 not found — regenerate unknown key returns 404', async () => {
      const res = await api.post(`/api-keys/${randomNonce().slice(0, 8)}-bad/regenerate`, {}, { jwt: session.jwt });
      expect([400, 404]).toContain(res.status);
    });
  });

  describe('DELETE /api-keys/:id', () => {
    test('TC-KEY-008 happy path — soft-revokes the currently active key', async () => {
      // Delete the live key. After TC-KEY-006 that's the regenerated id; fall
      // back to createdKeyId if regenerate did not run.
      const target = activeKeyId || createdKeyId;
      if (!target) return;
      const res = await api.delete(`/api-keys/${target}`, { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    test('TC-KEY-008b idempotent — deleting an already-revoked key returns 404', async () => {
      // The old, regenerated-away key (createdKeyId) is already revoked, so a
      // second revoke must 404 — confirms the revoke guard is idempotent.
      if (!createdKeyId || !activeKeyId) return;
      const res = await api.delete(`/api-keys/${createdKeyId}`, { jwt: session.jwt });
      expect(res.status).toBe(404);
      expect(getErrorCode(res)).toBe('NOT_FOUND');
    });

    test('TC-KEY-009 not found — deleting an already-revoked/unknown key returns 404', async () => {
      const fakeId = '00000000-0000-4000-8000-000000000000';
      const res = await api.delete(`/api-keys/${fakeId}`, { jwt: session.jwt });
      expect(res.status).toBe(404);
      expect(getErrorCode(res)).toBe('NOT_FOUND');
    });

    test('TC-KEY-010 unauthorized — delete without JWT returns 401', async () => {
      const res = await api.delete('/api-keys/00000000-0000-4000-8000-000000000000');
      expect(res.status).toBe(401);
    });
  });
});
