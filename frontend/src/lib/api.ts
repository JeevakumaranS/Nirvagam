import { BRANCH_CHANGED_EVENT, emitDataMutation } from '../hooks/useAutoRefresh';

export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:4000/api/v1`;
  }
  return 'http://localhost:4000/api/v1';
}

export interface RequestOptions extends RequestInit {
  params?: Record<string, any>;
  skipCache?: boolean;
}

export interface DownloadedFile {
  blob: Blob;
  fileName: string;
  contentType: string;
}

export class ApiError extends Error {
  status?: number;
  retryAfterSeconds?: number;

  constructor(message: string, status?: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isSubscriptionAccessError(error: unknown): boolean {
  const candidate = error as { status?: number; message?: string } | null;
  return Boolean(
    candidate?.status === 403 &&
      /subscription|organization access/i.test(candidate.message || ''),
  );
}

let refreshPromise: Promise<string | null> | null = null;
let activeBranchScope: string | null = null;

// In-flight GET deduplication & short-lived response cache to prevent burst 429s
const inFlightGets = new Map<string, Promise<any>>();
const inFlightControllers = new Set<AbortController>();
const getResponseCache = new Map<string, { expiresAt: number; data: any }>();
const GET_CACHE_TTL_MS = 1500;
const MAX_CACHE_ENTRIES = 100;
let rateLimitedUntil = 0;

export function clearApiCache() {
  getResponseCache.clear();
  inFlightGets.clear();
  rateLimitedUntil = 0;
}

export function setApiBranchScope(branchId: string | null) {
  const normalized = branchId && branchId !== 'ALL' ? branchId : 'ALL';
  if (activeBranchScope === normalized) return;
  activeBranchScope = normalized;
  for (const ctrl of inFlightControllers) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
  }
  inFlightControllers.clear();
  clearApiCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(BRANCH_CHANGED_EVENT, { detail: { branchId: normalized } }),
    );
    emitDataMutation('/branch-scope', 'SET');
  }
}

export function getApiBranchScope(): string {
  return activeBranchScope || 'ALL';
}

function makeUrl(endpoint: string, params?: Record<string, any>) {
  let url = `${getApiBaseUrl()}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  if (params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.append(key, String(value));
    });
    const encoded = query.toString();
    if (encoded) url += (url.includes('?') ? '&' : '?') + encoded;
  }
  return url;
}

function accessToken() {
  return typeof window !== 'undefined' ? localStorage.getItem('nirvagam_access_token') : null;
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const asSeconds = Number(headerValue);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(60, Math.ceil(asSeconds));
  }
  const parsedDate = Date.parse(headerValue);
  if (!Number.isNaN(parsedDate)) {
    const diffSec = Math.ceil((parsedDate - Date.now()) / 1000);
    return diffSec > 0 ? Math.min(60, diffSec) : 1;
  }
  return undefined;
}

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (refreshPromise) return refreshPromise;
  const refreshToken = localStorage.getItem('nirvagam_refresh_token');
  if (!refreshToken) return null;
  refreshPromise = fetch(`${getApiBaseUrl()}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  })
    .then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!response.ok) return null;
      const data = payload?.data ?? payload;
      if (!data?.accessToken) return null;
      localStorage.setItem('nirvagam_access_token', data.accessToken);
      if (data.refreshToken) localStorage.setItem('nirvagam_refresh_token', data.refreshToken);
      return data.accessToken;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

function expireSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('nirvagam_access_token');
  localStorage.removeItem('nirvagam_refresh_token');
  window.location.href = '/login';
}

function headersFor(options: RequestOptions, token: string | null) {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (activeBranchScope && activeBranchScope !== 'ALL' && !headers.has('X-Branch-ID')) {
    headers.set('X-Branch-ID', activeBranchScope);
  }
  return headers;
}

async function request(endpoint: string, options: RequestOptions, retry = true): Promise<Response> {
  const response = await fetch(makeUrl(endpoint, options.params), {
    ...options,
    cache: options.cache ?? 'no-store',
    headers: headersFor(options, accessToken()),
  });

  if (response.status === 429) {
    const retryAfter = parseRetryAfterSeconds(response.headers.get('Retry-After')) ?? 5;
    rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + retryAfter * 1000);
    return response;
  }

  if (
    response.status === 401 &&
    retry &&
    !endpoint.includes('/auth/login') &&
    !endpoint.includes('/auth/refresh')
  ) {
    const token = await refreshAccessToken();
    if (token) return request(endpoint, options, false);
    expireSession();
  }
  return response;
}

async function errorMessage(response: Response) {
  const payload = await response.json().catch(() => null);
  return payload?.message || payload?.errors?.[0] || `Request failed with status ${response.status}`;
}

function setCachedGet(key: string, data: any) {
  if (getResponseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = getResponseCache.keys().next().value;
    if (oldestKey) getResponseCache.delete(oldestKey);
  }
  getResponseCache.set(key, { expiresAt: Date.now() + GET_CACHE_TTL_MS, data });
}

export async function apiFetch<T = any>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const url = makeUrl(endpoint, options.params);
  const token = accessToken();
  const cacheKey = `${url}|${activeBranchScope || 'ALL'}|${token || ''}`;

  if (isGet && !options.skipCache && options.cache !== 'reload') {
    const cached = getResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    if (Date.now() < rateLimitedUntil) {
      const waitSec = Math.max(1, Math.ceil((rateLimitedUntil - Date.now()) / 1000));
      throw new ApiError(`Too many requests. Please wait ${waitSec}s before retrying.`, 429, waitSec);
    }
    if (!options.signal && inFlightGets.has(cacheKey)) {
      return inFlightGets.get(cacheKey) as Promise<T>;
    }
  } else if (!isGet && method !== 'HEAD') {
    getResponseCache.clear();
  }

  const internalController = isGet && !options.signal ? new AbortController() : null;
  if (internalController) {
    inFlightControllers.add(internalController);
  }
  const requestOptions: RequestOptions = internalController
    ? { ...options, signal: internalController.signal }
    : options;

  const exec = (async (): Promise<T> => {
    try {
      const response = await request(endpoint, requestOptions);
      if (!response.ok) {
        const retryAfter =
          response.status === 429
            ? parseRetryAfterSeconds(response.headers.get('Retry-After')) ?? 5
            : undefined;
        const message = await errorMessage(response);
        if (
          response.status === 403 &&
          typeof window !== 'undefined' &&
          (message.toLowerCase().includes('subscription') ||
            message.toLowerCase().includes('active subscription') ||
            message.toLowerCase().includes('organization access'))
        ) {
          window.dispatchEvent(
            new CustomEvent('nirvagam:subscription-blocked', { detail: { message } }),
          );
        }
        throw new ApiError(message, response.status, retryAfter);
      }
      if (method !== 'GET' && method !== 'HEAD') {
        emitDataMutation(endpoint, method);
      }
      const data = await response.json().catch(() => null);
      const result =
        data?.meta !== undefined && data?.data !== undefined
          ? data
          : data?.data !== undefined
            ? data.data
            : data;
      if (isGet && !options.skipCache && options.cache !== 'reload') {
        setCachedGet(cacheKey, result);
      }
      return result as T;
    } catch (error: any) {
      if (error?.name === 'AbortError') throw error;
      if (error instanceof ApiError) throw error;
      throw new ApiError(error?.message || 'Network error occurred');
    } finally {
      if (internalController) {
        inFlightControllers.delete(internalController);
      }
    }
  })();

  if (isGet && !options.signal && !options.skipCache && options.cache !== 'reload') {
    inFlightGets.set(cacheKey, exec);
    exec.finally(() => {
      if (inFlightGets.get(cacheKey) === exec) {
        inFlightGets.delete(cacheKey);
      }
    }).catch(() => undefined);
  }

  return exec;
}

function dispositionFileName(value: string | null, fallback: string) {
  const encoded = value?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) return decodeURIComponent(encoded.replace(/^"|"$/g, ''));
  return value?.match(/filename="?([^";]+)"?/i)?.[1] || fallback;
}

export async function apiDownload(
  endpoint: string,
  options: RequestOptions = {},
  fallbackFileName = 'download',
): Promise<DownloadedFile> {
  try {
    const response = await request(endpoint, options);
    if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
    const blob = await response.blob();
    return {
      blob,
      fileName: dispositionFileName(response.headers.get('Content-Disposition'), fallbackFileName),
      contentType: response.headers.get('Content-Type') || blob.type || 'application/octet-stream',
    };
  } catch (error: any) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error?.message || 'Download failed');
  }
}

export function saveDownloadedFile(file: DownloadedFile) {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
