import fc from 'fast-check';
import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode, getErrorMessage, isError } from '../helpers/response-normalizer';

/**
 * Cross-cutting error-format contract. The platform speaks two dialects:
 *   A) third-party-service: { error: { code, message, ...detail } }
 *   B) storage-service legacy: { success: false, error: "...", code? }
 * Both must yield a parseable code + message via the normalizer.
 *
 * Property-based fuzzing (fast-check) hammers the public, low-cost endpoints with
 * junk inputs and asserts the error envelope invariant holds for EVERY 4xx.
 */
describe('Error format contract', () => {
  beforeAll(async () => {
    await session.assertJwtAlive();
  });

  describe('Dialect A — third-party-service envelope', () => {
    test('TC-ERR-001 — 400 carries error.code + error.message (challenge)', async () => {
      const res = await api.post('/auth/social/challenge', { account: 'bad' });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
      expect(typeof getErrorMessage(res)).toBe('string');
    });

    test('TC-ERR-002 — 401 carries a stable AUTH_REQUIRED code', async () => {
      const res = await api.get('/subscriptions/me');
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });
  });

  describe('Dialect B — storage-service legacy envelope', () => {
    test('TC-ERR-003 — file 401 surfaces a code via the normalizer', async () => {
      const res = await api.get('/files');
      expect(res.status).toBe(401);
      // Gateway auth errors use dialect A ({error:{code}}) on the file mount.
      expect(getErrorCode(res)).toBe('API_KEY_REQUIRED');
    });
  });

  describe('Wrong HTTP method', () => {
    test('TC-ERR-004 — DELETE on /plans is rejected (404/405)', async () => {
      const res = await api.delete('/plans');
      expect([404, 405]).toContain(res.status);
    });
  });

  describe('Unknown route', () => {
    test('TC-ERR-005 — unknown path under prefix returns 404', async () => {
      const res = await api.get('/this-route-does-not-exist');
      expect(res.status).toBe(404);
    });
  });

  describe('Property-based fuzzing (fast-check)', () => {
    test('TC-ERR-006 — /auth/social/challenge: any non-address account → 400 VALIDATION with a code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            fc.string(),
            fc.integer().map(String),
            fc.constant(''),
            fc.hexaString({ minLength: 0, maxLength: 39 }).map(h => '0x' + h),
          ),
          async (account) => {
            const res = await api.post('/auth/social/challenge', { account });
            // Either it's a 400 VALIDATION, or (vanishingly) a valid 40-hex address → 200.
            if (res.status === 200) return true;
            expect(res.status).toBe(400);
            expect(isError(res)).toBe(true);
            expect(getErrorCode(res)).toBeTruthy();
            return true;
          }
        ),
        { numRuns: 15 }
      );
    });

    test('TC-ERR-007 — /registry/check-status: junk account never 5xx; always parseable error code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 50 }),
          async (account) => {
            const res = await api.get('/registry/check-status', { params: { account } });
            expect(res.status).toBeLessThan(500); // robustness: junk must not crash the server
            if (res.status >= 400) {
              expect(getErrorCode(res)).toBeTruthy();
            }
            return true;
          }
        ),
        { numRuns: 15 }
      );
    });

    test('TC-ERR-008 — protected routes reject every junk Bearer token with 401', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 60 }),
          async (token) => {
            const res = await api.get('/auth/me', { jwt: token });
            expect(res.status).toBe(401);
            return true;
          }
        ),
        { numRuns: 12 }
      );
    });
  });
});
