import { inventoryService } from './inventoryService';

export const CLIENT_INBOUND_FLAG = 'submodule:inventory:client_inbound';

export type AsnStatus = 'draft' | 'submitted' | 'receiving' | 'received' | 'closed' | 'cancelled';

export interface ItemRef { id: string; sku: string | null; name: string | null }

export interface CrossDockShipTo {
    name: string;
    line1: string;
    line2?: string;
    city: string;
    state?: string;
    postcode?: string;
    country?: string;
    phone?: string;
}

export interface AsnLine {
    id: string;
    asn_id: string;
    line_no: number;
    item_id: string;
    item: ItemRef | null;
    batch_number: string | null;
    expiry_date: string | null;
    expected_qty: number | string;
    received_qty: number | string;
    damaged_qty: number | string;
}

export interface ReceiptLine {
    id: string;
    asn_line_id: string | null;
    item_id: string;
    item: ItemRef | null;
    batch_number: string | null;
    serial_numbers: string[] | null;
    qty_good: number | string;
    qty_damaged: number | string;
    variance_kind: 'over' | 'short' | 'damaged' | 'unexpected' | null;
}

export interface AsnReceipt {
    id: string;
    received_at: string;
    received_by: string | null;
    lines: ReceiptLine[];
}

export interface VarianceLine {
    asn_line_id: string;
    line_no: number;
    item_id: string;
    expected_qty: number;
    received_qty: number;
    damaged_qty: number;
    variance_qty: number;
    short_qty: number;
    variance_kind: 'over' | 'short' | 'damaged' | null;
}

export interface ClientAsn {
    id: string;
    asn_number: string;
    owner_customer_id: string;
    warehouse_id: string;
    client_reference: string | null;
    carrier_name: string | null;
    expected_at: string | null;
    status: AsnStatus;
    source: string;
    is_cross_dock: boolean;
    cross_dock_ship_to: CrossDockShipTo | null;
    cross_dock_order_id: string | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
    lines?: AsnLine[];
    receipts?: AsnReceipt[];
    variance?: {
        lines: VarianceLine[];
        unexpected: Array<{ item_id: string; received_qty: number; damaged_qty: number }>;
    };
}

export interface AsnListResult {
    data: ClientAsn[];
    total: number;
    page: number;
    limit: number;
    summary: { expected_today: number; receiving: number; with_variance: number };
}

export interface ReceiptLinePayload {
    asn_line_id?: string;
    item_id: string;
    qty_good: number;
    qty_damaged?: number;
    batch_number?: string;
    serial_numbers?: string[];
}

export interface PutawayMovePayload {
    to_bin_id: string;
    item_id: string;
    quantity: number;
    batch_id?: string;
    asn_id?: string;
    owner_customer_id?: string;
}

export interface CrossDockOutcome { status: 'created' | 'failed' | 'not_applicable'; order_id?: string; error?: string }

const base = '/client-asns';
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body ?? {}) });

/** Client inbound (Inventory BE `/v1/inventory/client-asns`, `/putaway`, `/bin-stock`; flag submodule:inventory:client_inbound). */
export const clientAsnService = {
    list(q: { status?: AsnStatus; search?: string; page?: number; limit?: number; owner_customer_id?: string; warehouse_id?: string }): Promise<AsnListResult> {
        const params = new URLSearchParams();
        Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== '') params.set(k, String(v)); });
        return inventoryService.request(`${base}?${params.toString()}`);
    },
    get(id: string): Promise<ClientAsn> {
        return inventoryService.request(`${base}/${id}`);
    },
    create(dto: {
        owner_customer_id: string;
        warehouse_id: string;
        client_reference?: string;
        carrier_name?: string;
        expected_at?: string;
        notes?: string;
        is_cross_dock?: boolean;
        cross_dock_ship_to?: CrossDockShipTo;
        lines: Array<{ item_id: string; expected_qty: number; batch_number?: string; expiry_date?: string }>;
    }): Promise<ClientAsn> {
        return inventoryService.request(base, post(dto));
    },
    submit(id: string): Promise<ClientAsn> {
        return inventoryService.request(`${base}/${id}/submit`, post({}));
    },
    cancel(id: string, reason?: string): Promise<ClientAsn> {
        return inventoryService.request(`${base}/${id}/cancel`, post({ reason }));
    },
    close(id: string, reason?: string): Promise<ClientAsn> {
        return inventoryService.request(`${base}/${id}/close`, post({ reason }));
    },
    receive(id: string, idempotencyKey: string, lines: ReceiptLinePayload[]): Promise<{ replayed: boolean; receipt_id?: string; cross_dock: CrossDockOutcome; asn: ClientAsn }> {
        return inventoryService.request(`${base}/${id}/receipts`, post({ idempotency_key: idempotencyKey, lines }));
    },
    retryCrossDock(id: string): Promise<ClientAsn> {
        return inventoryService.request(`${base}/${id}/cross-dock/retry`, post({}));
    },
    putaway(dto: { idempotency_key: string; warehouse_id: string; moves: PutawayMovePayload[] }): Promise<{ replayed: boolean; moves: unknown[] }> {
        return inventoryService.request('/putaway', post(dto));
    },
};

export interface WarehouseRef { id: string; name: string }
export interface BinOption { value: string; label: string }

interface WarehouseList { data?: WarehouseRef[]; warehouses?: WarehouseRef[] }
interface WarehouseDetail {
    warehouse_locations?: Array<{ name: string; warehouse_bins?: Array<{ id: string; code: string; is_active?: boolean }> }>;
}

/** Message of a caught value, falling back when it is not an Error. */
export function errorMessage(e: unknown, fallback: string): string {
    return e instanceof Error && e.message ? e.message : fallback;
}

/** Warehouses of the org (the locations list endpoint answers an array or a wrapped list). */
export async function loadWarehouses(): Promise<WarehouseRef[]> {
    const res: WarehouseRef[] | WarehouseList | null = await inventoryService.getLocations();
    if (Array.isArray(res)) return res;
    return res?.data ?? res?.warehouses ?? [];
}

/** Active bins of one warehouse as "Location / code" options. */
export async function loadWarehouseBins(warehouseId: string): Promise<BinOption[]> {
    const wh: WarehouseDetail | null = await inventoryService.getWarehouse(warehouseId);
    return (wh?.warehouse_locations ?? []).flatMap((loc) =>
        (loc.warehouse_bins ?? []).filter((b) => b.is_active !== false).map((b) => ({ value: b.id, label: `${loc.name} / ${b.code}` })),
    );
}
