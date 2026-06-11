import { api } from './api-client';
import { session } from './session';

/**
 * Manual Stripe checkout gate.
 *
 * The subscription/checkout flow returns a real Stripe Checkout URL. We cannot
 * (and must not) automate card entry. When MANUAL_CHECKOUT=true:
 *   1. print the checkout URL,
 *   2. poll GET /subscriptions/me until the subscription becomes `active`
 *      (i.e. the user finished paying in the browser),
 *   3. resolve once active, or time out with a clear message.
 *
 * When MANUAL_CHECKOUT is falsy this helper is never invoked — the test only
 * asserts a redirectUrl came back and stops there (CI-safe).
 */
export const MANUAL_CHECKOUT = (process.env.MANUAL_CHECKOUT || '').toLowerCase() === 'true';

export async function waitForCheckoutCompletion(
  checkoutUrl: string,
  opts: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<boolean> {
  const timeoutMs = opts.timeoutMs ?? 10 * 60 * 1000; // 10 min
  const intervalMs = opts.intervalMs ?? 5000;

  /* eslint-disable no-console */
  console.log('\n========================================================');
  console.log('  MANUAL STRIPE CHECKOUT REQUIRED');
  console.log('  Open this URL in a browser and complete payment:');
  console.log('  ' + checkoutUrl);
  console.log('  Use a Stripe test card (e.g. 4242 4242 4242 4242).');
  console.log('  Polling /subscriptions/me until the sub goes ACTIVE...');
  console.log('========================================================\n');
  /* eslint-enable no-console */

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await api.get('/subscriptions/me', { jwt: session.jwt });
    const status = res.body?.subscription?.status;
    if (status === 'active') {
      // eslint-disable-next-line no-console
      console.log('  Subscription is now ACTIVE — checkout completed.');
      return true;
    }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  // eslint-disable-next-line no-console
  console.warn('  Timed out waiting for checkout completion.');
  return false;
}
