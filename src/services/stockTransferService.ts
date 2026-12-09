import { inventoryService } from './inventoryService';

export type TransferStatus = 'draft' | 'in_transit' | 'received' | 'cancelled';

export interface TransferLine {
    id: string;
    item_id: string;
    item?: { id: string; name: string; sku?: string } | null;
    quantity: number;
    quantity_shipped: number;
    quantity_received: number;
    quantity_returned: number;
    quantity_in_transit: number;
}

export interface StockTransfer {
    id: string;
    transfer_number: string;
    status: TransferStatus;
    from_warehouse_id: string;
    to_warehouse_id: string;
    from_warehouse_name?: string | null;
    to_warehouse_name?: string | null;
    reference?: string | null;
    expected_at?: string | null;
    notes?: string | null;
    shipped_at?: string | null;
    received_at?: string | null;
    cancelled_at?: string | null;
    created_at: string;
    line_count?: number;
    total_quantity?: number;
    lines?: TransferLine[];
    movements?: Array<{ id: string; warehouse_id: string; quantity: number; created_at: string }>;
}

const base = '/stock-transfers';
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

/** Two-step transfers (Inventory BE `/v1/inventory/stock-transfers`, flag submodule:inventory:transfer_in_transit). */
export const stockTransferService = {
    async list(status?: TransferStatus): Promise<{ data: StockTransfer[]; total: number }> {
        const qs = status ? `?status=${status}&limit=200` : '?limit=200';
        const res = await inventoryService.request(`${base}${qs}`);
        return { data: res?.data ?? [], total: res?.total ?? 0 };
    },
    get(id: string): Promise<StockTransfer> {
        return inventoryService.request(`${base}/${id}`);
    },
    createDraft(dto: {
        from_warehouse_id: string;
        to_warehouse_id: string;
        expected_at?: string;
        reference?: string;
        notes?: string;
        lines: Array<{ item_id: string; quantity: number }>;
    }): Promise<StockTransfer> {
        return inventoryService.request(base, json(dto));
    },
    ship(id: string, idempotencyKey: string): Promise<StockTransfer> {
        return inventoryService.request(`${base}/${id}/ship`, json({ idempotency_key: idempotencyKey }));
    },
    receive(id: string, lines: Array<{ line_id: string; quantity: number }>, idempotencyKey: string): Promise<StockTransfer> {
        return inventoryService.request(`${base}/${id}/receive`, json({ lines, idempotency_key: idempotencyKey }));
    },
    cancel(id: string, idempotencyKey: string): Promise<StockTransfer> {
        return inventoryService.request(`${base}/${id}/cancel`, json({ idempotency_key: idempotencyKey }));
    },
};
