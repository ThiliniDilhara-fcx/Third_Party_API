import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode } from '../helpers/response-normalizer';
import { randomAddress, randomNonce, isUuid } from '../helpers/generators';

/**
 * Authentication module.
 * On-chain ZKP setup is OUT OF SCOPE (account assumed zkp_setup_completed=true).
 * We test the public challenge endpoints, the JWT-gated profile read, and the
 * 401/403 gating paths. We do NOT attempt to forge wallet signatures on /verify.
 */
describe('Auth', () => {
  beforeAll(async () => {
    await session.assertJwtAlive();
  });

  // ── GET /auth/me ──────────────────────────────────────────────────
  describe('GET /auth/me', () => {
    test('TC-AUTH-001 happy path — returns the developer profile with valid JWT', async () => {
      const res = await api.get('/auth/me', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(isUuid(res.body.id)).toBe(true);
      expect(typeof res.body.walletAddress).toBe('string');
      expect(res.body.walletAddress.toLowerCase()).toBe(session.walletAddress.toLowerCase());
      expect(res.body).toHaveProperty('zkpSetupCompleted');
      // gateway should echo a correlation id on every proxied request
      expect(res.correlationId).toBeDefined();
    });

    test('TC-AUTH-002 unauthorized — missing JWT returns 401 AUTH_REQUIRED', async () => {
      const res = await api.get('/auth/me');
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });

    test('TC-AUTH-003 unauthorized — malformed JWT returns 401', async () => {
      const res = await api.get('/auth/me', { jwt: 'not.a.jwt' });
      expect(res.status).toBe(401);
    });
  });

  // ── POST /auth/social/challenge ───────────────────────────────────
  describe('POST /auth/social/challenge', () => {
    test('TC-AUTH-004 happy path — issues a nonce + message for a valid address', async () => {
      const account = session.walletAddress || randomAddress();
      const res = await api.post('/auth/social/challenge', { account });
      // eslint-disable-next-line no-console
      console.error('DEBUG TC-AUTH-004', JSON.stringify({ account, status: res.status, body: res.body }));
      expect(res.status).toBe(200);
      expect(res.body.account.toLowerCase()).toBe(account.toLowerCase());
      expect(res.body.nonce).toMatch(/^[0-9a-f]{64}$/i);
      expect(typeof res.body.message).toBe('string');
      expect(typeof res.body.expiresAt).toBe('string');
    });

    test('TC-AUTH-005 invalid input — bad address returns 400 VALIDATION', async () => {
      const res = await api.post('/auth/social/challenge', { account: 'not-an-address' });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-AUTH-006 invalid input — missing account returns 400 VALIDATION', async () => {
      const res = await api.post('/auth/social/challenge', {});
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });
  });

  // ── POST /auth/social/verify (negative only — no real signature) ──
  describe('POST /auth/social/verify', () => {
    test('TC-AUTH-007 invalid input — empty body returns 400 VALIDATION', async () => {
      const res = await api.post('/auth/social/verify', {});
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-AUTH-008 challenge invalid — fabricated nonce/signature rejected (401)', async () => {
      const res = await api.post('/auth/social/verify', {
        authToken: 'meta', email: 'qa@example.com', provider: 'google',
        account: randomAddress(), nonce: randomNonce(), signature: '0x' + 'ab'.repeat(65),
      });
      expect(res.status).toBe(401);
      expect(['CHALLENGE_INVALID', 'SIGNATURE_INVALID']).toContain(getErrorCode(res));
    });
  });

  // ── POST /auth/challenge (EIP-712) ────────────────────────────────
  describe('POST /auth/challenge (EIP-712)', () => {
    test('TC-AUTH-009 happy path — returns a typed EIP-712 challenge', async () => {
      const res = await api.post('/auth/challenge', { address: randomAddress() });
      expect(res.status).toBe(200);
      expect(res.body.nonce).toMatch(/^[0-9a-f]{64}$/i);
      expect(res.body).toHaveProperty('domain');
      expect(res.body).toHaveProperty('types');
      expect(res.body).toHaveProperty('primaryType');
    });

    test('TC-AUTH-010 invalid input — missing address returns 400 VALIDATION', async () => {
      const res = await api.post('/auth/challenge', {});
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });
  });

  // ── POST /auth/verify (EIP-712, negative only) ────────────────────
  describe('POST /auth/verify (EIP-712)', () => {
    test('TC-AUTH-011 invalid — fabricated signature rejected (400/401)', async () => {
      const res = await api.post('/auth/verify', {
        address: randomAddress(), signature: '0x' + 'cd'.repeat(65), nonce: randomNonce(),
      });
      expect([400, 401]).toContain(res.status);
      expect(['VALIDATION', 'AUTH_INVALID']).toContain(getErrorCode(res));
    });
  });

  // ── ZKP setup gating (on-chain OUT OF SCOPE) ──────────────────────
  describe('POST /auth/setup/challenge (JWT)', () => {
    test('TC-AUTH-012 unauthorized — no JWT returns 401 AUTH_REQUIRED', async () => {
      const res = await api.post('/auth/setup/challenge', { smartAccountAddress: session.walletAddress });
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });
  });
});
