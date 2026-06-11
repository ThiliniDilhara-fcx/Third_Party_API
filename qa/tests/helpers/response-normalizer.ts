import { ApiResponse } from './api-client';

/**
 * The platform speaks TWO envelope dialects:
 *
 *  A) third-party-service (auth/plans/subs/keys/dashboard/registry,
 *     AND storage-service upload + download):
 *       success: { ...fields... }
 *       error:   { "error": { "code": "...", "message": "...", ...detail } }
 *
 *  B) storage-service legacy (GET /files, GET /files/:id, DELETE /files/:id):
 *       success: { "success": true, "data": { ... } }
 *       error:   { "success": false, "error": "Human message", "code": "OPTIONAL", "detail": "..." }
 *
 * These helpers read EITHER shape so a single assertion works across both.
 */

/** Pull the stable machine code out of either dialect. */
export function getErrorCode(res: ApiResponse): string | null {
  const b = res.body;
  if (!b || typeof b !== 'object') return null;
  // dialect A
  if (b.error && typeof b.error === 'object' && b.error.code) return b.error.code;
  // dialect B (code sits alongside `error` string, optional)
  if (b.success === false && b.code) return b.code;
  return null;
}

/** Pull the human-readable message out of either dialect. */
export function getErrorMessage(res: ApiResponse): string | null {
  const b = res.body;
  if (!b || typeof b !== 'object') return null;
  if (b.error && typeof b.error === 'object' && b.error.message) return b.error.message;
  if (typeof b.error === 'string') return b.error; // dialect B
  return null;
}

/** True if the response carries an error in either dialect. */
export function isError(res: ApiResponse): boolean {
  const b = res.body;
  if (!b || typeof b !== 'object') return res.status >= 400;
  if (b.success === false) return true;             // dialect B
  if (b.error !== undefined && b.error !== null) return true; // dialect A or B-string
  return res.status >= 400;
}

/**
 * Unwrap a success payload. Dialect B nests under `.data`; dialect A is the body itself.
 */
export function getData<T = any>(res: ApiResponse): T {
  const b = res.body;
  if (b && typeof b === 'object' && b.success === true && 'data' in b) return b.data as T;
  return b as T;
}

/** Length of a list payload regardless of array-vs-{items}-vs-{data} shape. */
export function listLength(res: ApiResponse): number {
  const b = res.body;
  if (Array.isArray(b)) return b.length;
  if (!b || typeof b !== 'object') return 0;
  if (Array.isArray(b.data)) return b.data.length;       // dialect B list
  if (Array.isArray(b.items)) return b.items.length;
  if (Array.isArray(b.plans)) return b.plans.length;     // GET /plans
  if (Array.isArray(b.keys)) return b.keys.length;       // GET /api-keys
  if (Array.isArray(b.invoices)) return b.invoices.length;
  if (Array.isArray(b.usage)) return b.usage.length;
  return 0;
}

/** Convenience: assert an error response with a specific code, returns the code. */
export function expectErrorCode(res: ApiResponse, ...allowed: string[]): void {
  const code = getErrorCode(res);
  if (!allowed.includes(code as string)) {
    throw new Error(
      `Expected error code one of [${allowed.join(', ')}] but got ${code}\n` +
      `status=${res.status} body=${JSON.stringify(res.body)}`
    );
  }
}
