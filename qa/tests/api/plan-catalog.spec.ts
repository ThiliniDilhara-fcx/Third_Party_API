import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode, listLength } from '../helpers/response-normalizer';
import { isUuid, runId } from '../helpers/generators';

/**
 * Plan catalog. GET /plans is public. Admin CRUD requires JWT + an admin-wallet
 * allowlist; our test wallet is NOT an admin, so admin routes should be rejected
 * (we assert the rejection rather than mutate the catalog).
 */
describe('Plan catalog', () => {
  let firstPlanId: string | undefined;

  describe('GET /plans (public)', () => {
    test('TC-PLAN-001 happy path — lists enabled plans with full shape', async () => {
      const res = await api.get('/plans');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.plans)).toBe(true);
      expect(listLength(res)).toBeGreaterThan(0);
      const plan = res.body.plans[0];
      firstPlanId = plan.id;
      expect(isUuid(plan.id)).toBe(true);
      expect(typeof plan.code).toBe('string');
      expect(['pay_as_you_go', 'fixed']).toContain(plan.billingModel);
      expect(plan.enabled).toBe(true);
      expect(plan).toHaveProperty('rateLimitUploadsPerMin');
      expect(plan).toHaveProperty('maxFileSizeBytes');
    });

    test('TC-PLAN-002 — every returned plan is enabled (public catalog hides disabled)', async () => {
      const res = await api.get('/plans');
      expect(res.status).toBe(200);
      for (const p of res.body.plans) expect(p.enabled).toBe(true);
    });
  });

  // Admin routes — our wallet is not on THIRD_PARTY_ADMIN_WALLETS.
  describe('Admin /admin/plans (JWT + admin allowlist)', () => {
    test('TC-PLAN-003 unauthorized — admin list without JWT is rejected', async () => {
      const res = await api.get('/admin/plans');
      expect([401, 403]).toContain(res.status);
    });

    test('TC-PLAN-004 forbidden — non-admin wallet cannot list all plans', async () => {
      const res = await api.get('/admin/plans', { jwt: session.jwt });
      // Either gateway denies (403) or, if reachable, requires admin.
      expect([401, 403]).toContain(res.status);
      expect(getErrorCode(res)).toBeTruthy();
    });

    test('TC-PLAN-005 forbidden — non-admin cannot create a plan (no catalog mutation)', async () => {
      const res = await api.post('/admin/plans', {
        code: `qa_${runId()}`, name: 'QA Plan', billingModel: 'fixed',
        storageBytes: 1, durationMonths: 1, priceMicros: '0', enabled: false,
      }, { jwt: session.jwt });
      expect([401, 403]).toContain(res.status);
    });
  });
});
