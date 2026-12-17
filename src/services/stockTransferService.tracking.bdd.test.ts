/**
 * stockTransferService: tracked ship/receive requests — BDD specs (Pulse 7985b8e1, W1.16).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('./inventoryService', () => ({ inventoryService: { request: (...a: any[]) => h.request(...a) } }));

import { stockTransferService } from './stockTransferService';

const bodyOf = (call = 0) => JSON.parse(h.request.mock.calls[call][1].body);

describe('stockTransferService ship', () => {
  beforeEach(() => { vi.clearAllMocks(); h.request.mockResolvedValue({ id: 't1' }); });

  it('Given serial and batch selections / When shipping / Then they are posted to the ship route with the key', async () => {
    const lines = [
      { line_id: 'l1', serial_numbers: ['SN-1', 'SN-2'] },
      { line_id: 'l2', batches: [{ batch_id: 'b1', quantity: 6 }] },
    ];
    await stockTransferService.ship('t1', 'key-1', lines);
    expect(h.request.mock.calls[0][0]).toBe('/stock-transfers/t1/ship');
    expect(h.request.mock.calls[0][1].method).toBe('POST');
    expect(bodyOf()).toEqual({ idempotency_key: 'key-1', lines });
  });

  it('Given an untracked transfer / When shipping without lines / Then the body is only the idempotency key (unchanged)', async () => {
    await stockTransferService.ship('t1', 'key-1');
    expect(bodyOf()).toEqual({ idempotency_key: 'key-1' });
  });

  it('Given an empty lines array / When shipping / Then no lines key is sent', async () => {
    await stockTransferService.ship('t1', 'key-1', []);
    expect(bodyOf()).toEqual({ idempotency_key: 'key-1' });
  });

  it('Given the server rejects with a coded error / When shipping / Then the rejection reaches the caller', async () => {
    h.request.mockRejectedValue(new Error('Select the serial numbers'));
    await expect(stockTransferService.ship('t1', 'k', [{ line_id: 'l1', serial_numbers: [] }])).rejects.toThrow('Select the serial numbers');
  });
});

describe('stockTransferService receive', () => {
  beforeEach(() => { vi.clearAllMocks(); h.request.mockResolvedValue({ id: 't1' }); });

  it('Given serials and batches for tracked lines / When receiving / Then they travel with the line quantity', async () => {
    const lines = [
      { line_id: 'l1', quantity: 1, serial_numbers: ['SN-1'] },
      { line_id: 'l2', quantity: 4, batches: [{ batch_id: 'b1', quantity: 4 }] },
      { line_id: 'l3', quantity: 5 },
    ];
    await stockTransferService.receive('t1', lines, 'rk');
    expect(h.request.mock.calls[0][0]).toBe('/stock-transfers/t1/receive');
    expect(bodyOf()).toEqual({ lines, idempotency_key: 'rk' });
  });
});

describe('stockTransferService availableTracking', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('Given an item and a source warehouse / When the pickable serials and batches are loaded / Then both ids are in the query', async () => {
    const payload = { tracking_mode: 'serial', batches: [], serials: [{ serial_id: 's1', serial_number: 'SN-1' }] };
    h.request.mockResolvedValue(payload);
    const r = await stockTransferService.availableTracking('item-1', 'wh-1');
    const url = new URL(h.request.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/stock/lots');
    expect(url.searchParams.get('item_id')).toBe('item-1');
    expect(url.searchParams.get('warehouse_id')).toBe('wh-1');
    expect(r).toEqual(payload);
  });

  it('Given ids with special characters / When loaded / Then they are URL-encoded', async () => {
    h.request.mockResolvedValue({ tracking_mode: 'unit', batches: [], serials: [] });
    await stockTransferService.availableTracking('a&b', 'c d');
    const raw: string = h.request.mock.calls[0][0];
    expect(raw).not.toContain('a&b');
    expect(new URL(raw, 'http://x').searchParams.get('item_id')).toBe('a&b');
  });
});
