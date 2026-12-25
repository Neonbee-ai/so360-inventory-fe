import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { inventoryService } from './inventoryService';

const mockFetch = vi.fn();
const ok = (body: unknown) => ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as any;
const fail = () => ({ ok: false, status: 500, json: () => Promise.resolve(null) }) as any;
const codes = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `tc${from + i}`, name: `Tax ${from + i}`, rate: 5 }));

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal('fetch', mockFetch);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  inventoryService.setOrgId('org-1');
  inventoryService.setTenantId('t-1');
  inventoryService.setAccessToken('tok');
  inventoryService.clearOrgStaticCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('inventoryService.getTaxCodes paging', () => {
  it('Given more codes than one page holds / When loaded / Then every page is read in order', async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ data: codes(1, 500), meta: { total: 501, last_page: 2 } }))
      .mockResolvedValueOnce(ok({ data: codes(501, 1), meta: { total: 501, last_page: 2 } }));

    const result = await inventoryService.getTaxCodes();

    expect(result).toHaveLength(501);
    expect(result[500].id).toBe('tc501');
    const urls = mockFetch.mock.calls.map(([url]) => new URL(String(url), 'http://core'));
    expect(urls.map(u => [u.searchParams.get('limit'), u.searchParams.get('page')])).toEqual([['500', '1'], ['500', '2']]);
  });

  it('Given an org without tax codes / When loaded / Then one request is made and the list is empty', async () => {
    mockFetch.mockResolvedValue(ok({ data: [], meta: { total: 0, last_page: 0 } }));
    expect(await inventoryService.getTaxCodes()).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('Given the second page fails / When loaded again / Then no partial list is returned or cached', async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ data: codes(1, 500), meta: { last_page: 2 } }))
      .mockResolvedValueOnce(fail())
      .mockResolvedValueOnce(ok({ data: codes(1, 3), meta: { last_page: 1 } }));

    expect(await inventoryService.getTaxCodes()).toEqual([]);
    expect(await inventoryService.getTaxCodes()).toHaveLength(3);
  });

  it('Given an unexpected payload / When loaded / Then the list is empty and is not cached', async () => {
    mockFetch.mockResolvedValueOnce(ok({ nope: true })).mockResolvedValueOnce(ok(codes(1, 1)));
    expect(await inventoryService.getTaxCodes()).toEqual([]);
    expect(await inventoryService.getTaxCodes()).toHaveLength(1);
  });

  it('Given the network is down / When loaded / Then the error reaches the caller', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    await expect(inventoryService.getTaxCodes()).rejects.toThrow('offline');
  });
});
