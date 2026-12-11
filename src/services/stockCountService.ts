import { inventoryService } from './inventoryService';
import type { LossReason, StockCount, StockCountLine, StockCountStatus } from '../utils/stockCounts';

const json = (method: 'POST' | 'PATCH', body: unknown) => ({ method, body: JSON.stringify(body) });

/** Counted quantity (and loss reason) for one line; the BE derives variance. */
export interface CountLineInput {
    item_id: string;
    variant_id?: string | null;
    actual_qty: number;
    reason_code?: string | null;
}

/** Stock counts (Inventory BE `/v1/stock-counts`, flag submodule:inventory:stock_count). */
export const stockCountService = {
    async list(status?: StockCountStatus): Promise<StockCount[]> {
        const res = await inventoryService.requestV1(`/stock-counts${status ? `?status=${status}` : ''}`);
        return Array.isArray(res) ? res : (res?.data ?? []);
    },
    get(id: string): Promise<StockCount> {
        return inventoryService.requestV1(`/stock-counts/${encodeURIComponent(id)}`);
    },
    create(dto: { warehouse_id: string; count_date?: string; notes?: string; owner_customer_id?: string }): Promise<StockCount> {
        return inventoryService.requestV1('/stock-counts', json('POST', dto));
    },
    saveLines(id: string, lines: CountLineInput[]): Promise<StockCount> {
        return inventoryService.requestV1(`/stock-counts/${encodeURIComponent(id)}`, json('PATCH', { lines }));
    },
    /** Books one adjustment per non-zero variance. 409 when the count is already posted. */
    post(id: string): Promise<StockCount> {
        return inventoryService.requestV1(`/stock-counts/${encodeURIComponent(id)}/post`, { method: 'POST' });
    },
    async lossReasons(): Promise<LossReason[]> {
        const res = await inventoryService.requestV1('/loss-reasons');
        const rows: LossReason[] = Array.isArray(res) ? res : (res?.data ?? []);
        return rows.filter((r) => r.is_active);
    },
};

export type { StockCountLine };
