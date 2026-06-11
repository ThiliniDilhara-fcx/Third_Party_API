import * as path from 'path';
import * as dotenv from 'dotenv';
import { api } from './api-client';
import { getErrorCode } from './response-normalizer';

dotenv.config({ path: path.resolve(__dirname, '../../.env.test') });

/**
 * Auth/session manager.
 *  - Loads the JWT from .env.test (refreshable by hand — JWTs live ~2h).
 *  - Lazily mints (and caches) an ApiKey tpk_ secret for file routes, or reuses
 *    a pre-supplied one from API_KEY_SECRET.
 *  - Tracks minted key ids so the suite can revoke them on teardown.
 */
class Session {
  jwt: string;
  walletAddress: string;
  email: string;
  apiKeyId?: string;
  private apiKeySecret: string | null;
  private mintedKeyIds: string[] = [];

  constructor() {
    this.jwt = (process.env.JWT_TOKEN || process.env.JWT_PRIMARY || '').trim();
    this.walletAddress = (process.env.WALLET_ADDRESS || '').trim();
    this.email = (process.env.EMAIL || '').trim();
    this.apiKeyId = (process.env.API_KEY_ID || '').trim() || undefined;
    this.apiKeySecret = (process.env.API_KEY_SECRET || '').trim() || null;
  }

  hasJwt(): boolean {
    return this.jwt.length > 0;
  }

  /** Cheap liveness probe — flags an expired/invalid JWT early with a clear message. */
  async assertJwtAlive(): Promise<void> {
    const res = await api.get('/auth/me', { jwt: this.jwt });
    if (res.status === 401 || getErrorCode(res) === 'AUTH_REQUIRED') {
      throw new Error(
        'JWT is expired or invalid (401 AUTH_REQUIRED). ' +
        'Paste a fresh JWT_TOKEN into qa/.env.test (tokens live ~2h) and re-run.'
      );
    }
  }

  /**
   * Return a usable tpk_ secret for file routes. Order:
   *  1. API_KEY_SECRET from env (if provided).
   *  2. A freshly minted key via POST /api-keys (secret shown once — we keep it).
   * Throws a descriptive error if minting is blocked (e.g. no active sub / ZKP).
   */
  async getApiKeySecret(): Promise<string> {
    if (this.apiKeySecret) return this.apiKeySecret;

    const res = await api.post('/api-keys', { name: `qa-${Date.now()}` }, { jwt: this.jwt });
    if (res.status === 201 && res.body?.secret) {
      this.apiKeySecret = res.body.secret;
      if (res.body.id) this.mintedKeyIds.push(res.body.id);
      return this.apiKeySecret!;
    }
    const code = getErrorCode(res);
    throw new Error(
      `Could not mint an API key for file tests (status ${res.status}, code ${code}). ` +
      `File-route tests require an active subscription + completed ZKP setup. ` +
      `Body: ${JSON.stringify(res.body)}`
    );
  }

  trackMintedKey(id: string): void {
    if (id) this.mintedKeyIds.push(id);
  }

  /** Best-effort revoke of every key this run created. Safe to call repeatedly. */
  async cleanup(): Promise<void> {
    for (const id of this.mintedKeyIds.splice(0)) {
      try {
        await api.delete(`/api-keys/${id}`, { jwt: this.jwt });
      } catch {
        /* ignore cleanup errors */
      }
    }
  }
}

export const session = new Session();
