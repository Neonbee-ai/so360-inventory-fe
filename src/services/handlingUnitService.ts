import { inventoryService } from './inventoryService';

export const HANDLING_UNITS_FLAG = 'submodule:inventory:handling_units';

export type HuType = 'pallet' | 'carton' | 'tote' | 'other';
export type HuStatus = 'open' | 'closed' | 'in_stock' | 'picked' | 'shipped' | 'void';
export type ScanKind = 'hu' | 'bin' | 'asn' | 'item' | 'serial' | 'batch';

export interface HandlingUnit {
    id: string;
    code: string;
    hu_type: HuType;
    parent_hu_id: string | null;
    owner_customer_id: string | null;
    warehouse_id: string | null;
    bin_id: string | null;
    status: HuStatus;
    gross_weight_kg: number | string | null;
    length_cm: number | string | null;
    width_cm: number | string | null;
    height_cm: number | string | null;
    asn_id: string | null;
    created_at: string;
    updated_at: string;
    content_lines?: number;
}

export interface HuContent {
    id: string;
    hu_id: string;
    item_id: string;
    batch_id: string | null;
    serial_ids: string[] | null;
    quantity: number | string;
    item: { id: string; sku: string | null; name: string | null } | null;
}

export interface HandlingUnitDetail extends HandlingUnit {
    bin_code: string | null;
    parent_code: string | null;
    contents: HuContent[];
    children: HandlingUnit[];
}

export interface HuListResult { data: HandlingUnit[]; total: number; page: number; limit: number }

export interface ScanResult {
    kind: ScanKind;
    id: string;
    label: string;
    owner_customer_id: string | null;
    data: Record<string, unknown>;
}

const base = '/handling-units';
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body ?? {}) });

/** Handling units and scan resolve (Inventory BE `/v1/inventory/handling-units`, `/scan/:code`; flag submodule:inventory:handling_units). */
export const handlingUnitService = {
    list(q: { status?: HuStatus; hu_type?: HuType; warehouse_id?: string; search?: string; page?: number; limit?: number }): Promise<HuListResult> {
        const params = new URLSearchParams();
        Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== '') params.set(k, String(v)); });
        return inventoryService.request(`${base}?${params.toString()}`);
    },
    get(id: string): Promise<HandlingUnitDetail> {
        return inventoryService.request(`${base}/${id}`);
    },
    create(dto: { hu_type: HuType; warehouse_id: string; owner_customer_id?: string; parent_hu_id?: string; asn_id?: string }): Promise<HandlingUnit> {
        return inventoryService.request(base, post(dto));
    },
    update(id: string, dto: { hu_type?: HuType; parent_hu_id?: string | null }): Promise<HandlingUnit> {
        return inventoryService.request(`${base}/${id}`, { method: 'PATCH', body: JSON.stringify(dto) });
    },
    pack(id: string, dto: { item_id: string; quantity: number; batch_id?: string; serial_ids?: string[] }): Promise<{ content_id: string; hu: HandlingUnitDetail }> {
        return inventoryService.request(`${base}/${id}/contents`, post(dto));
    },
    unpack(id: string, contentId: string): Promise<HandlingUnitDetail> {
        return inventoryService.request(`${base}/${id}/contents/${contentId}`, { method: 'DELETE' });
    },
    close(id: string): Promise<HandlingUnit> {
        return inventoryService.request(`${base}/${id}/close`, post({}));
    },
    voidUnit(id: string): Promise<HandlingUnit> {
        return inventoryService.request(`${base}/${id}/void`, post({}));
    },
    move(id: string, dto: { idempotency_key: string; to_bin_id: string; to_warehouse_id?: string }): Promise<{ replayed: boolean; bin_id: string }> {
        return inventoryService.request(`${base}/${id}/move`, post(dto));
    },
    pick(id: string, idempotencyKey: string): Promise<{ replayed: boolean; status: HuStatus }> {
        return inventoryService.request(`${base}/${id}/pick`, post({ idempotency_key: idempotencyKey }));
    },
    scan(code: string, warehouseId?: string): Promise<ScanResult> {
        const qs = warehouseId ? `?warehouse_id=${encodeURIComponent(warehouseId)}` : '';
        return inventoryService.request(`/scan/${encodeURIComponent(code)}${qs}`);
    },
};
