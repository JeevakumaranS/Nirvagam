import { ApiError, apiFetch, clearApiCache } from './api';

describe('API Request Optimization & 429 Handling', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearApiCache();
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('deduplicates identical concurrent GET requests into a single network call', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ data: [{ id: '1' }], meta: { total: 1, page: 1, limit: 10, totalPages: 1 } }),
    });
    global.fetch = fetchMock as any;

    const [r1, r2, r3] = await Promise.all([
      apiFetch('/products', { params: { page: 1, limit: 10 } }),
      apiFetch('/products', { params: { page: 1, limit: 10 } }),
      apiFetch('/products', { params: { page: 1, limit: 10 } }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1.meta.total).toBe(1);
    expect(r2.meta.total).toBe(1);
    expect(r3.meta.total).toBe(1);
  });

  it('does not retry 429 responses and respects Retry-After header', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ 'Retry-After': '12' }),
      json: async () => ({ message: 'Too Many Requests' }),
    });
    global.fetch = fetchMock as any;

    let caught: any;
    try {
      await apiFetch('/sales/invoices', { params: { page: 1, limit: 10 } });
    } catch (err) {
      caught = err;
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(429);
    expect(caught.retryAfterSeconds).toBe(12);

    // Subsequent GET during Retry-After cooldown fails fast without hitting fetch
    await expect(
      apiFetch('/sales/invoices', { params: { page: 2, limit: 10 } }),
    ).rejects.toThrow(/Too many requests/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('invalidates short-lived GET cache after a mutating POST request', async () => {
    let counter = 0;
    const fetchMock = jest.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if ((init?.method || 'GET') === 'GET') {
        counter += 1;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ data: { count: counter } }),
        };
      }
      return {
        ok: true,
        status: 201,
        headers: new Headers(),
        json: async () => ({ data: { ok: true } }),
      };
    });
    global.fetch = fetchMock as any;

    const first = await apiFetch('/customers');
    const cached = await apiFetch('/customers');
    expect(first.count).toBe(1);
    expect(cached.count).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await apiFetch('/customers', { method: 'POST', body: JSON.stringify({ name: 'Test' }) });
    const afterMutation = await apiFetch('/customers');
    expect(afterMutation.count).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
