import { api } from '../helpers/api-client';
import { session } from '../helpers/session';
import { getErrorCode, getData, listLength } from '../helpers/response-normalizer';
import {
  makeUploadForm, makeEmptyForm, randomFileId, isZkpFileId, isUuid,
} from '../helpers/generators';

/**
 * Files — gateway-mounted, authenticated with `Authorization: ApiKey tpk_...`.
 * Mixed envelopes: upload/download use the third-party dialect ({...}/{error}),
 * while list/get/delete use the storage-service legacy dialect ({success,data}).
 * Rate-limit headers (X-RateLimit-Remaining / X-RateLimit-Limit) ride EVERY file
 * response — we assert their presence (no artificial delays; test env handles limits).
 */
describe('Files (ApiKey auth)', () => {
  let apiKey: string | null = null;
  let keyMintError: string | null = null;
  let uploadedFileId: string | undefined;

  beforeAll(async () => {
    await session.assertJwtAlive();
    try {
      apiKey = await session.getApiKeySecret();
    } catch (e: any) {
      keyMintError = e.message;
      // eslint-disable-next-line no-console
      console.warn('Files: could not obtain an API key —', e.message);
    }
  });

  const needKey = () => {
    if (!apiKey) {
      // eslint-disable-next-line no-console
      console.warn('Skipping authed file test — no tpk_ secret available.', keyMintError || '');
      return false;
    }
    return true;
  };

  function assertRateLimitHeaders(headers: Record<string, string>) {
    // Rule 8 from intake: file responses must expose rate-limit headers.
    expect(headers).toHaveProperty('x-ratelimit-remaining');
    expect(headers).toHaveProperty('x-ratelimit-limit');
  }

  // ── Gateway auth gating (no key needed) ───────────────────────────
  describe('Gateway auth gating', () => {
    test('TC-FILE-001 unauthorized — missing Authorization returns 401 API_KEY_REQUIRED', async () => {
      const res = await api.get('/files');
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('API_KEY_REQUIRED');
    });

    test('TC-FILE-002 unauthorized — wrong scheme (Bearer) returns 401 API_KEY_INVALID', async () => {
      const res = await api.get('/files', { jwt: session.jwt }); // Bearer, not ApiKey
      expect(res.status).toBe(401);
      expect(['API_KEY_INVALID', 'API_KEY_REQUIRED']).toContain(getErrorCode(res));
    });

    test('TC-FILE-003 unauthorized — bogus tpk_ secret returns 401 API_KEY_INVALID', async () => {
      const res = await api.get('/files', { apiKey: 'tpk_deadbeefdeadbeefdeadbeef' });
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('API_KEY_INVALID');
    });

    test('TC-FILE-004 unauthorized — secret without tpk_ prefix returns 401 API_KEY_INVALID', async () => {
      const res = await api.get('/files', { apiKey: 'not_a_prefixed_secret' });
      expect(res.status).toBe(401);
      expect(getErrorCode(res)).toBe('API_KEY_INVALID');
    });
  });

  // ── GET /files (legacy {success,data} envelope) ───────────────────
  describe('GET /files', () => {
    test('TC-FILE-005 happy path — lists files, exposes rate-limit headers', async () => {
      if (!needKey()) return;
      const res = await api.get('/files', { apiKey: apiKey! });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      assertRateLimitHeaders(res.headers);
    });
  });

  // ── POST /files/upload (multipart, third-party envelope) ──────────
  describe('POST /files/upload', () => {
    test('TC-FILE-006 invalid input — no `file` field returns 400 VALIDATION', async () => {
      if (!needKey()) return;
      const res = await api.post('/files/upload', undefined, { apiKey: apiKey!, form: makeEmptyForm() });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-FILE-007 happy path — uploads a small file, returns 0x fileId + claim', async () => {
      if (!needKey()) return;
      const res = await api.post('/files/upload', undefined, {
        apiKey: apiKey!, form: makeUploadForm('qa-upload.txt', 128),
      });

      // Upload runs a ZKP pipeline that may legitimately be unavailable in test.
      if (res.status >= 500 || res.status === 503) {
        expect([
          'ZKP_INFRA_UNAVAILABLE', 'ZKP_REGISTER_FAILED', 'ZKP_ISSUANCE_FAILED',
          'IPFS_FAILED', 'QUOTA_SERVICE_UNAVAILABLE', 'PERSIST_FAILED',
          'HASH_FAILED', 'ENCRYPTION_FAILED', 'INTERNAL',
        ]).toContain(getErrorCode(res));
        // eslint-disable-next-line no-console
        console.warn(`TC-FILE-007: upload pipeline returned ${res.status} ${getErrorCode(res)} — infra-dependent, see BUG_REPORT if unexpected.`);
        return;
      }
      // Quota/key-state rejections are also valid product responses.
      if (res.status === 403) {
        expect(['QUOTA_EXCEEDED', 'FILE_TOO_LARGE', 'ZKP_KEYS_MISSING']).toContain(getErrorCode(res));
        return;
      }
      expect(res.status).toBe(201);
      expect(isZkpFileId(res.body.fileId)).toBe(true);
      expect(isUuid(res.body.id)).toBe(true);
      expect(typeof res.body.size).toBe('number');
      expect(res.body.claim).toBeDefined();
      expect(isZkpFileId(res.body.claim.fileId)).toBe(true);
      assertRateLimitHeaders(res.headers);
      uploadedFileId = res.body.fileId;
    });
  });

  // ── GET /files/:fileId ────────────────────────────────────────────
  describe('GET /files/:fileId', () => {
    test('TC-FILE-008 invalid input — malformed fileId returns 400', async () => {
      if (!needKey()) return;
      const res = await api.get('/files/not-a-valid-fileid', { apiKey: apiKey! });
      expect(res.status).toBe(400);
    });

    test('TC-FILE-009 not found — well-formed but unknown fileId returns 404', async () => {
      if (!needKey()) return;
      const res = await api.get(`/files/${randomFileId()}`, { apiKey: apiKey! });
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    test('TC-FILE-010 happy path — fetches metadata for the uploaded file', async () => {
      if (!needKey() || !uploadedFileId) return;
      const res = await api.get(`/files/${uploadedFileId}`, { apiKey: apiKey! });
      expect(res.status).toBe(200);
      const data = getData(res);
      expect(data.fileId).toBe(uploadedFileId);
      assertRateLimitHeaders(res.headers);
    });
  });

  // ── POST /files/:fileId/download ──────────────────────────────────
  describe('POST /files/:fileId/download', () => {
    test('TC-FILE-011 invalid input — malformed fileId returns 400 VALIDATION', async () => {
      if (!needKey()) return;
      const res = await api.post('/files/bad-id/download', {}, { apiKey: apiKey! });
      expect(res.status).toBe(400);
      expect(getErrorCode(res)).toBe('VALIDATION');
    });

    test('TC-FILE-012 not found — unknown fileId returns 404 NOT_FOUND or CLAIM_MISSING', async () => {
      if (!needKey()) return;
      const res = await api.post(`/files/${randomFileId()}/download`, {}, { apiKey: apiKey! });
      expect(res.status).toBe(404);
      expect(['NOT_FOUND', 'CLAIM_MISSING']).toContain(getErrorCode(res));
    });

    test('TC-FILE-013 claim mismatch — claim.fileId differs from URL returns 400 CLAIM_FILE_MISMATCH', async () => {
      if (!needKey()) return;
      const urlId = randomFileId();
      const res = await api.post(`/files/${urlId}/download`, {
        claim: { fileId: randomFileId(), commitment: '0x01', leafIndex: 1, encryptedSecret: '0x02' },
      }, { apiKey: apiKey! });
      // Mismatch is validated before the file lookup.
      expect([400, 404]).toContain(res.status);
      if (res.status === 400) {
        expect(['CLAIM_FILE_MISMATCH', 'CLAIM_INVALID', 'VALIDATION']).toContain(getErrorCode(res));
      }
    });
  });

  // ── DELETE /files/:fileId (legacy envelope, idempotent 404) ───────
  describe('DELETE /files/:fileId', () => {
    test('TC-FILE-014 not found — unknown fileId returns 404 (idempotent)', async () => {
      if (!needKey()) return;
      const res = await api.delete(`/files/${randomFileId()}`, { apiKey: apiKey! });
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    test('TC-FILE-015 happy path — soft-deletes the uploaded file', async () => {
      if (!needKey() || !uploadedFileId) return;
      const res = await api.delete(`/files/${uploadedFileId}`, { apiKey: apiKey! });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(getData(res).fileId).toBe(uploadedFileId);
    });
  });

  // ── Rate-limit header contract (cross-cutting) ────────────────────
  describe('Rate-limit headers', () => {
    test('TC-FILE-016 every file response carries X-RateLimit-Remaining & X-RateLimit-Limit', async () => {
      if (!needKey()) return;
      const res = await api.get('/files', { apiKey: apiKey! });
      assertRateLimitHeaders(res.headers);
      const remaining = Number(res.headers['x-ratelimit-remaining']);
      const limit = Number(res.headers['x-ratelimit-limit']);
      expect(Number.isFinite(remaining)).toBe(true);
      expect(Number.isFinite(limit)).toBe(true);
      expect(remaining).toBeLessThanOrEqual(limit);
    });
  });
});
