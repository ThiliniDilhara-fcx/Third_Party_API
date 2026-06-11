import axios, { AxiosRequestConfig, AxiosResponse, Method } from 'axios';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env.test') });

/**
 * Gateway host (no path). The third-party API lives under /api/v1/third-party.
 * File routes are under /api/v1/third-party/files. The Stripe webhook is at
 * /webhooks/third-party/stripe (different prefix) — pass `absolute: true`.
 */
export const HOST = (process.env.BASE_URL || 'https://sw.api.test.bethelnet.au').replace(/\/+$/, '');
export const API_PREFIX = '/api/v1/third-party';

export interface ApiResponse<T = any> {
  status: number;
  body: T;
  headers: Record<string, string>;
  correlationId: string | undefined;
  /** raw axios response, escape hatch */
  raw: AxiosResponse;
}

export interface RequestOptions {
  /** Bearer JWT */
  jwt?: string | null;
  /** ApiKey tpk_... secret (file routes) */
  apiKey?: string | null;
  /** extra headers, merged last (wins) */
  headers?: Record<string, string>;
  /** treat `path` as absolute (skip API_PREFIX) — for /webhooks/* */
  absolute?: boolean;
  /** form-data body (multipart). When set, do not also pass `data`. */
  form?: import('form-data');
  /** query params */
  params?: Record<string, any>;
}

/** Build the Authorization header from whichever scheme is provided. */
function authHeader(opts: RequestOptions): Record<string, string> {
  if (opts.apiKey) return { Authorization: `ApiKey ${opts.apiKey}` };
  if (opts.jwt) return { Authorization: `Bearer ${opts.jwt}` };
  return {};
}

async function request<T = any>(
  method: Method,
  resourcePath: string,
  data: any,
  opts: RequestOptions = {}
): Promise<ApiResponse<T>> {
  const url = opts.absolute
    ? `${HOST}${resourcePath}`
    : `${HOST}${API_PREFIX}${resourcePath}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...authHeader(opts),
  };

  let payload = data;
  if (opts.form) {
    payload = opts.form;
    Object.assign(headers, opts.form.getHeaders());
  } else if (data !== undefined && data !== null) {
    headers['Content-Type'] = 'application/json';
  }
  Object.assign(headers, opts.headers || {});

  const config: AxiosRequestConfig = {
    method,
    url,
    headers,
    data: payload,
    params: opts.params,
    validateStatus: () => true, // never throw on HTTP status — assertions own that
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    timeout: 55000,
  };

  const res = await axios(config);
  const respHeaders = (res.headers || {}) as Record<string, string>;
  return {
    status: res.status,
    body: res.data,
    headers: respHeaders,
    correlationId: respHeaders['x-correlation-id'],
    raw: res,
  };
}

export const api = {
  get:    <T = any>(p: string, opts?: RequestOptions) => request<T>('GET', p, undefined, opts),
  post:   <T = any>(p: string, body?: any, opts?: RequestOptions) => request<T>('POST', p, body, opts),
  put:    <T = any>(p: string, body?: any, opts?: RequestOptions) => request<T>('PUT', p, body, opts),
  patch:  <T = any>(p: string, body?: any, opts?: RequestOptions) => request<T>('PATCH', p, body, opts),
  delete: <T = any>(p: string, opts?: RequestOptions) => request<T>('DELETE', p, undefined, opts),
};
