import FormData from 'form-data';
import { randomBytes } from 'crypto';

/** Unique suffix so re-runs never collide (409). */
export function runId(): string {
  return Date.now().toString().slice(-6) + randomBytes(2).toString('hex');
}

/** A syntactically valid-looking 0x EOA address (not necessarily registered). */
export function randomAddress(): string {
  return '0x' + randomBytes(20).toString('hex');
}

/** A valid 0x + 64-hex ZKP fileId (used to probe 404 vs 400 on file routes). */
export function randomFileId(): string {
  return '0x' + randomBytes(32).toString('hex');
}

/** A 64-hex nonce shaped like the ones /challenge issues. */
export function randomNonce(): string {
  return randomBytes(32).toString('hex');
}

export function randomEmail(): string {
  return `qa-${runId()}@example.com`;
}

/** Build a small in-memory multipart body for upload tests. */
export function makeUploadForm(name = `qa-${runId()}.txt`, bytes = 64): FormData {
  const form = new FormData();
  const content = Buffer.from(randomBytes(bytes));
  form.append('file', content, { filename: name, contentType: 'application/octet-stream' });
  return form;
}

/** Empty multipart body (no `file` field) — for the 400 VALIDATION path. */
export function makeEmptyForm(): FormData {
  const form = new FormData();
  form.append('notfile', 'x');
  return form;
}

// ── Security payloads ───────────────────────────────────────────────
export const SQLI = "'; DROP TABLE users; --";
export const XSS = '<script>alert("xss")</script>';
export function longString(n = 10000): string {
  return 'A'.repeat(n);
}

// ── Format validators ───────────────────────────────────────────────
export function isJwt(t: unknown): boolean {
  return typeof t === 'string' && t.split('.').length === 3 && t.split('.').every(p => p.length > 0);
}
export function isUuid(s: unknown): boolean {
  return typeof s === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
export function isZkpFileId(s: unknown): boolean {
  return typeof s === 'string' && /^0x[0-9a-fA-F]{64}$/.test(s);
}
export function isIso8601(s: unknown): boolean {
  if (typeof s !== 'string') return false;
  const d = new Date(s);
  return !isNaN(d.getTime());
}
export function isTpkPrefix(s: unknown): boolean {
  return typeof s === 'string' && s.startsWith('tpk_');
}
