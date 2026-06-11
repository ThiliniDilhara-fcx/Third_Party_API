import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode } from '../helpers/response-normalizer';
import { isUuid, randomNonce } from '../helpers/generators';
import { MANUAL_CHECKOUT, waitForCheckoutCompletion } from '../helpers/manual-gate';

/**
 * Subscriptions. All routes require JWT + ZKP setup complete (assumed true for
 * the seeded account). The real Stripe Checkout flow is gated behind
 * MANUAL_CHECKOUT — by default we only assert the redirectUrl is returned and
 * then stop, so the suite stays CI-safe. Set MANUAL_CHECKOUT=true to pause and
 * complete payment in a browser.
 */
describe('Subscriptions', () => {
  beforeAll(async () => {
    await session.assertJwtAlive();
  });

  describe('GET /subscriptions/me', () => {
    test('TC-SUB-001 happy path — returns effective subscription envelope', async () => {
      const res = await api.get('/subscriptions/me', { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('subscription');
      expect(res.body).toHaveProperty('scheduledChange');
      if (res.body.subscription) {
        const s = res.body.subscription;
        expect(isUuid(s.id)).toBe(true);
        expect(typeof s.status).toBe('string');
        expect(s.plan).toBeDefined();
      }
    });

    test('TC-SUB-002 unauthorized — no JWT returns 401 AUTH_REQUIRED', async () => {
      const res = await api.get('/subscriptions/me');
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('AUTH_REQUIRED');
    });
  });

  describe('POST /subscriptions', () => {
    test('TC-SUB-003 unauthorized — no JWT returns 401', async () => {
      const res = await api.post('/subscriptions', {
        planId: randomNonce(), successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      });
      expect(res.status).toBe(401);
    });

    test('TC-SUB-004 invalid input — missing required fields returns 400 VALIDATION', async () => {
      const res = await api.post('/subscriptions', {}, { jwt: session.jwt });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-SUB-005 not found / conflict — unknown planId rejected (404 NOT_FOUND or 409 CONFLICT)', async () => {
      // Use a well-formed but non-existent uuid as planId.
      const res = await api.post('/subscriptions', {
        planId: '00000000-0000-4000-8000-000000000000',
        successUrl: 'https://dash/ok', cancelUrl: 'https://dash/no',
      }, { jwt: session.jwt });
      // If the account already has an effective sub, server answers 409 CONFLICT first.
      expect([404, 409]).toContain(res.status);
      expect(['NOT_FOUND', 'CONFLICT', 'IN_GRACE']).toContain(getErrorCode(res));
    });

    test('TC-SUB-006 checkout flow — fixed plan returns a Stripe redirectUrl (MANUAL gate)', async () => {
      // Find a fixed plan to subscribe to.
      const plans = await api.get('/plans');
      const code = process.env.CHECKOUT_PLAN_CODE || '100gb_1m';
      const target = (plans.body.plans || []).find((p: any) => p.code === code && p.billingModel === 'fixed')
        || (plans.body.plans || []).find((p: any) => p.billingModel === 'fixed');

      if (!target) {
        // eslint-disable-next-line no-console
        console.warn('TC-SUB-006: no fixed plan available to test checkout — skipping assertion.');
        return;
      }

      const res = await api.post('/subscriptions', {
        planId: target.id,
        successUrl: 'https://dashboard.test/billing/success',
        cancelUrl: 'https://dashboard.test/billing/cancelled',
      }, { jwt: session.jwt });

      // If an effective sub already exists, this correctly conflicts — that's a valid result.
      if (res.status === 409) {
        expect(['CONFLICT', 'IN_GRACE']).toContain(getErrorCode(res));
        // eslint-disable-next-line no-console
        console.warn('TC-SUB-006: account already has an effective subscription (409) — use /change-plan to test checkout.');
        return;
      }

      expect(res.status).toBe(200);
      expect(typeof res.body.redirectUrl === 'string' || res.body.setupIntentClientSecret).toBeTruthy();
      expect(isUuid(res.body.pendingSubscriptionId)).toBe(true);

      if (MANUAL_CHECKOUT && res.body.redirectUrl) {
        const completed = await waitForCheckoutCompletion(res.body.redirectUrl);
        expect(completed).toBe(true);
      } else if (res.body.redirectUrl) {
        // eslint-disable-next-line no-console
        console.log('TC-SUB-006: checkout URL =', res.body.redirectUrl,
          '(set MANUAL_CHECKOUT=true to complete payment and verify activation)');
      }
    });
  });

  describe('POST /subscriptions/change-plan (proration)', () => {
    test('TC-SUB-007 unauthorized — no JWT returns 401', async () => {
      const res = await api.post('/subscriptions/change-plan', {
        newPlanId: '00000000-0000-4000-8000-000000000000',
        successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      });
      expect(res.status).toBe(401);
    });

    test('TC-SUB-008 invalid input — missing newPlanId returns 400 VALIDATION', async () => {
      const res = await api.post('/subscriptions/change-plan', {
        successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      }, { jwt: session.jwt });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-SUB-009 no current sub / not found — unknown plan rejected with a stable code', async () => {
      const res = await api.post('/subscriptions/change-plan', {
        newPlanId: '00000000-0000-4000-8000-000000000000',
        successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      }, { jwt: session.jwt });
      expect([404, 409]).toContain(res.status);
      expect([
        'NO_CURRENT_SUBSCRIPTION', 'NOT_FOUND', 'SAME_PLAN',
        'CHANGE_IN_PROGRESS', 'PLAN_DISABLED', 'PLAN_QUOTA_TOO_SMALL',
      ]).toContain(getErrorCode(res));
    });

    test('TC-SUB-010 same plan guard — changing to current plan returns 409 SAME_PLAN (if subbed)', async () => {
      const me = await api.get('/subscriptions/me', { jwt: session.jwt });
      const currentPlanId = me.body?.subscription?.plan?.id;
      if (!currentPlanId) {
        // eslint-disable-next-line no-console
        console.warn('TC-SUB-010: no active sub — SAME_PLAN guard not applicable, skipping.');
        return;
      }
      const res = await api.post('/subscriptions/change-plan', {
        newPlanId: currentPlanId, successUrl: 'https://x/ok', cancelUrl: 'https://x/no',
      }, { jwt: session.jwt });
      expect([409]).toContain(res.status);
      expect(['SAME_PLAN', 'CHANGE_IN_PROGRESS']).toContain(getErrorCode(res));
    });
  });

  describe('POST /subscriptions/cancel', () => {
    test('TC-SUB-011 unauthorized — no JWT returns 401', async () => {
      const res = await api.post('/subscriptions/cancel', {});
      expect(res.status).toBe(401);
    });

    // Happy-path cancel is now exercised (no longer skipped). For a FIXED plan
    // the server keeps access until period_end (grace), so this does not revoke
    // file-route access mid-run. This spec runs last alphabetically, after the
    // files/api-key suites, so ordering is also safe.
    test('TC-SUB-011b happy path — cancels the active subscription (200 + grace)', async () => {
      const me = await api.get('/subscriptions/me', { jwt: session.jwt });
      const status = me.body?.subscription?.status;
      // Only meaningful when there is an active sub to cancel.
      if (status !== 'active') {
        const res = await api.post('/subscriptions/cancel', {}, { jwt: session.jwt });
        // No active sub → documented 404; if already cancelled-in-grace some
        // builds also answer 200 idempotently.
        expect([200, 404]).toContain(res.status);
        return;
      }
      const res = await api.post('/subscriptions/cancel', {}, { jwt: session.jwt });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(['fixed', 'pay_as_you_go']).toContain(res.body.billingModel);
      // Fixed → ISO effectiveUntil (grace); PAYG → null (immediate revoke).
      if (res.body.billingModel === 'fixed') {
        expect(typeof res.body.effectiveUntil).toBe('string');
      } else {
        expect(res.body.effectiveUntil).toBeNull();
      }
      // Verify the state moved off "active".
      const after = await api.get('/subscriptions/me', { jwt: session.jwt });
      expect(after.body?.subscription?.status).not.toBe('active');
    });
  });

  describe('POST /subscriptions/scheduled-change/cancel', () => {
    test('TC-SUB-012 unauthorized — no JWT returns 401', async () => {
      const res = await api.post('/subscriptions/scheduled-change/cancel', {});
      expect(res.status).toBe(401);
    });

    test('TC-SUB-013 no scheduled change — returns 404 NO_SCHEDULED_CHANGE (proration era)', async () => {
      const res = await api.post('/subscriptions/scheduled-change/cancel', {}, { jwt: session.jwt });
      // Modern proration flow rarely creates scheduled rows, so 404 is expected.
      expect([404, 409]).toContain(res.status);
      expect(['NO_SCHEDULED_CHANGE', 'ALREADY_ACTIVATED']).toContain(getErrorCode(res));
    });
  });
});
