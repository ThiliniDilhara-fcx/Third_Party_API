import { api } from '../helpers/api-client';
import { getErrorCode } from '../helpers/response-normalizer';

/**
 * Stripe webhook — POST /webhooks/third-party/stripe (NOT under /api/v1/third-party,
 * so `absolute: true`). Signature is verified inside third-party-service against
 * THIRD_PARTY_STRIPE_WEBHOOK_SECRET. We cannot forge a valid Stripe signature, so
 * we only verify the SECURITY contract: unsigned / mis-signed payloads are
 * rejected (the endpoint must not process events without a valid signature).
 *
 * NOTE: the doc says the service returns 200 to Stripe even on internal handler
 * errors so retries don't pile up — but that is AFTER signature verification.
 * A missing/invalid signature must still be rejected (4xx), which is what we test.
 */
describe('Stripe webhook', () => {
  const WEBHOOK_PATH = '/webhooks/third-party/stripe';

  test('TC-HOOK-001 security — missing stripe-signature header is rejected (4xx)', async () => {
    const res = await api.post(WEBHOOK_PATH, { id: 'evt_test', type: 'checkout.session.completed' }, {
      absolute: true,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  test('TC-HOOK-002 security — invalid stripe-signature is rejected (4xx)', async () => {
    const res = await api.post(WEBHOOK_PATH, { id: 'evt_test', type: 'invoice.paid' }, {
      absolute: true,
      headers: { 'stripe-signature': 't=123,v1=deadbeef' },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  test('TC-HOOK-003 security — empty body with bogus signature is rejected (4xx)', async () => {
    const res = await api.post(WEBHOOK_PATH, {}, {
      absolute: true,
      headers: { 'stripe-signature': 'garbage' },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
