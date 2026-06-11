import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode } from '../helpers/response-normalizer';
import { isIso8601 } from '../helpers/generators';

/**
 * Dashboard reads — JWT-only (no ZKP/active-sub gate) so the shell renders during
 * onboarding. invoices type/status enums are widened (proration release):
 * unknown `type` should be tolerated by clients.
 */
describe('Dashboard reads', () => {
  beforeAll(async () => {
    await session.assertJwtAlive();
  });

  describe('GET /dashboard/overview', () => {
    test('TC-DASH-001 happy path — returns subscription + apiKeys counters', async () => {
      const res = await api.get('/dashboard/overview', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('subscription'); // may be null
      expect(res.body).toHaveProperty('apiKeys');
      expect(typeof res.body.apiKeys.active).toBe('number');
      expect(typeof res.body.apiKeys.total).toBe('number');
    });

    test('TC-DASH-002 unauthorized — no JWT returns 401 AUTH_REQUIRED', async () => {
      const res = await api.get('/dashboard/overview');
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });
  });

  describe('GET /dashboard/usage', () => {
    test('TC-DASH-003 happy path — returns period bounds + daily usage array', async () => {
      const res = await api.get('/dashboard/usage', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('usage');
      expect(Array.isArray(res.body.usage)).toBe(true);
      if (res.body.periodStart) expect(isIso8601(res.body.periodStart)).toBe(true);
    });

    test('TC-DASH-004 unauthorized — no JWT returns 401', async () => {
      const res = await api.get('/dashboard/usage');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /dashboard/keys', () => {
    test('TC-DASH-005 happy path — alias of GET /api-keys (same list shape)', async () => {
      const res = await api.get('/dashboard/keys', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.keys)).toBe(true);
    });

    test('TC-DASH-006 unauthorized — no JWT returns 401', async () => {
      const res = await api.get('/dashboard/keys');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /dashboard/invoices', () => {
    test('TC-DASH-007 happy path — returns invoices with widened type/status enums', async () => {
      const res = await api.get('/dashboard/invoices', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.invoices)).toBe(true);
      const knownTypes = ['ONETIME', 'PAYG_PERIOD', 'PRORATION_CHARGE', 'PRORATION_REFUND'];
      const knownStatus = ['PENDING', 'PAID', 'FAILED'];
      for (const inv of res.body.invoices) {
        expect(typeof inv.amount).toBe('number');
        // type may be widened beyond the doc — only assert known ones are valid.
        if (knownTypes.includes(inv.type) && inv.type === 'PRORATION_REFUND') {
          expect(inv.amount).toBeLessThan(0); // refunds are negative
        }
        expect(knownStatus).toContain(inv.status);
        // proration rows carry null planCode
        if (inv.type === 'PRORATION_CHARGE' || inv.type === 'PRORATION_REFUND') {
          expect(inv.planCode === null || inv.planCode === undefined).toBe(true);
        }
      }
    });

    test('TC-DASH-008 unauthorized — no JWT returns 401', async () => {
      const res = await api.get('/dashboard/invoices');
      expect(res.status).toBe(401);
    });
  });
});
