import { createRequestCache } from './requestCache';
import { notifyQuotaExceeded } from './quotaExceeded';
import type {
    CategoryMetadata,
    AgentOption,
    DeveloperOption,
    DeveloperProfile,
    OwnerPartner,
    StockOverviewResponse,
    DeveloperRole,
    DeveloperUpdate,
    GenerateUnitsDto,
    GenerateUnitsResult,
    ProjectAvailability,
    UnitAllocation,
    UnitStatusOverride,
    UnitStatusOverrideResult,
} from '../types/inventory';
import { toCounts } from '../utils/unitGrid';
import { toDeveloperProfile } from '../utils/developerProfile';

class TaxCodesUnavailableError extends Error {}

/**
 * Statuses that mean "this can no longer receive material". Kept as exclusion
 * lists rather than allow-lists so a new in-flight status added by Projects or
 * Manufacturing shows up in the allocation dropdowns instead of silently
 * disappearing from them.
 */
const CLOSED_PROJECT_STATUSES = new Set([
    'completed',
    'closed',
    'cancelled',
    'canceled',
    'archived',
]);

/**
 * Build-time origins for the cross-service lookups below, read by their FULL
 * literal key.
 *
 * Vite substitutes `import.meta.env.VITE_X` only where the key is written out
 * in source. A dynamic `env[someVariable]` has no key to match, so it depends
 * on the whole env object surviving into the bundle — which is exactly the
 * assumption that already shipped `http://localhost:3006` to production here.
 * Naming the keys makes the substitution observable in the built artifact.
 */
const CROSS_SERVICE_BUILD_ENV: Record<string, string | undefined> = {
    VITE_SO360_PROJECTS_API: (import.meta as any).env.VITE_SO360_PROJECTS_API,
    VITE_SO360_MANUFACTURING_API: (import.meta as any).env.VITE_SO360_MANUFACTURING_API,
    VITE_SO360_PEOPLE_API: (import.meta as any).env.VITE_SO360_PEOPLE_API,
};

const CLOSED_WORK_ORDER_STATUSES = new Set([
    'completed',
    'closed',
    'cancelled',
    'canceled',
    'done',
]);

/** Backend caps `limit` at 1000 (default 50). */
const ITEMS_PAGE_LIMIT = 1000;
/** Safety stop: 100k items. */
const ITEMS_MAX_PAGES = 100;

/** Core partner row fields read for owner pickers. */
interface PartnerRow { id?: string; name?: string; display_name?: string; email?: string | null }

class InventoryService {
    private orgId: string | null = null;
    private tenantId: string | null = null;
    private accessToken: string | null = null;
    private inventoryOrigin: string;
    private coreOrigin: string;
    private baseUrl: string;
    // Locations, tax codes and settings are org-static and read on most item/stock
    // pages. Coalesce concurrent reads and serve a short TTL keyed by org; a fresh
    // org via setOrgId clears it so we never serve another org's data.
    private orgStaticCache = createRequestCache({ defaultTtlMs: 30_000, maxEntries: 50 });
    // Set by any successful write: the next getItems() asks the backend to
    // skip its stale-while-revalidate list cache (?fresh=1) so the list shows
    // the write at once.
    private itemsListDirty = false;

    constructor() {
        const win = typeof window !== 'undefined' ? (window as any) : undefined;
        // Bare `import.meta.env` — see procurementService for why the
        // optional-chained form silently ships localhost.
        const env = (import.meta as any).env || {};

        const isNeonbeeHost =
            typeof window !== 'undefined' &&
            (window.location.hostname === 'neonbee.app' ||
                window.location.hostname.endsWith('.neonbee.app'));

        const invOrigin =
            (win && win.VITE_SO360_INVENTORY_API) ||
            env.VITE_SO360_INVENTORY_API ||
            (isNeonbeeHost ? 'https://api.neonbee.app/inventory' : 'http://localhost:3006');

        const coreOrigin =
            (win && win.VITE_SO360_CORE_API) ||
            env.VITE_SO360_CORE_API ||
            (isNeonbeeHost ? 'https://api.neonbee.app/core' : 'http://localhost:3000');

        this.inventoryOrigin = String(invOrigin).replace(/\/$/, '');
        this.coreOrigin = String(coreOrigin).replace(/\/$/, '');
        this.baseUrl = `${this.inventoryOrigin}/v1/inventory`;
    }

    setOrgId(id: string) {
        if (this.orgId !== id) this.orgStaticCache.invalidate();
        this.orgId = id;
    }

    setTenantId(id: string) {
        this.tenantId = id;
    }

    setAccessToken(token: string) {
        this.accessToken = token;
    }

    getOrgId() {
        return this.orgId;
    }

    /** Drop the org-static (locations/tax-codes/settings) cache. */
    clearOrgStaticCache() {
        this.orgStaticCache.invalidate();
        this.itemsListDirty = false;
    }

    public async request(endpoint: string, options: RequestInit = {}) {
        return this.send(this.baseUrl, endpoint, options);
    }

    /** Routes served under `/v1/<resource>` rather than `/v1/inventory` (stock counts, loss reasons). */
    public async requestV1(endpoint: string, options: RequestInit = {}) {
        return this.send(`${this.inventoryOrigin}/v1`, endpoint, options);
    }

    private async send(base: string, endpoint: string, options: RequestInit = {}) {
        if (!this.orgId) throw new Error('OrgId not set');

        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.accessToken}`,
            'X-Tenant-Id': this.tenantId || '',
            'X-Org-Id': this.orgId || '',
            ...options.headers,
        };

        const response = await fetch(`${base}${endpoint}`, {
            ...options,
            headers,
        });
        await notifyQuotaExceeded(response);

        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'API Request failed' }));
            const message = Array.isArray(error?.message) ? error.message.join(', ') : error?.message;
            // Keep the HTTP status so callers can tell blocked (400/409) from other failures.
            throw Object.assign(new Error(message || 'API Request failed'), { status: response.status });
        }

        // A successful settings write (UoMs, categories, …) makes the cached
        // settings stale — drop it so the next getSettings reads fresh.
        const method = (options.method || 'GET').toUpperCase();
        if (method !== 'GET') this.itemsListDirty = true;
        if (method !== 'GET' && endpoint.startsWith('/settings/')) {
            this.orgStaticCache.invalidate(`settings|${this.orgId}`);
        }
        // A successful item write (create/update/delete) makes the cached
        // reference catalog stale — drop it so the next getItems() reads fresh.
        if (method !== 'GET' && endpoint.startsWith('/items')) {
            this.orgStaticCache.invalidate(`items|${this.orgId}`);
        }

        return response.json();
    }

    // Items
    async getItems(params?: {
        search?: string;
        categoryId?: string;
        /** Comma-separated item types, filtered on the server. */
        type?: string;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        page?: number;
        limit?: number;
        /** Only items whose photos are small or far from square (server-derived flag). */
        imageNeedsAttention?: boolean;
    }) {
        const query = new URLSearchParams();
        if (params?.search) query.append('search', params.search);
        if (params?.categoryId) query.append('category_id', params.categoryId);
        if (params?.type) query.append('type', params.type);
        if (params?.imageNeedsAttention) query.append('image_needs_attention', 'true');
        if (params?.sortBy) query.append('sort_by', params.sortBy);
        if (params?.sortOrder) query.append('sort_order', params.sortOrder);
        if (params?.page) query.append('page', params.page.toString());
        if (params?.limit) query.append('limit', params.limit.toString());
        if (this.itemsListDirty) {
            query.append('fresh', '1');
            this.itemsListDirty = false;
        }
        const queryStr = query.toString();
        // The param-less call is the org reference catalog read that the
        // Adjustments/Transfers tabs re-run on every toggle. Serve it from the
        // short-TTL cache so toggling does not re-fetch the whole catalog; any
        // search/sort/paginated call (queryStr present) bypasses the cache and
        // hits the network exactly as before.
        if (!queryStr) {
            return this.orgStaticCache.run(`items|${this.orgId}`, () =>
                this.request(`/items/${this.orgId}`),
            );
        }
        return this.request(`/items/${this.orgId}?${queryStr}`);
    }

    /**
     * Every item for the org, paged server-side (the API caps a page at 1000
     * and defaults to 50, so a param-less or limit=10000 read silently drops
     * items). Pages through using the response total; cached per org with the
     * same short TTL / invalidation key family as the reference catalog read.
     * Use only where the full list is truly needed; pickers should call
     * getItems({ search, limit }) instead.
     */
    async getAllItems(): Promise<any[]> {
        const PAGE = ITEMS_PAGE_LIMIT;
        return this.orgStaticCache.run(`items|${this.orgId}|all`, async () => {
            const all: any[] = [];
            for (let page = 1; page <= ITEMS_MAX_PAGES; page++) {
                const res: any = await this.getItems({ page, limit: PAGE });
                const rows: any[] = Array.isArray(res) ? res : res?.data || [];
                all.push(...rows);
                const total = res?.pagination?.total;
                const totalPages = res?.pagination?.totalPages;
                const done =
                    rows.length === 0 ||
                    (typeof totalPages === 'number' && page >= totalPages) ||
                    (typeof total === 'number' && all.length >= total) ||
                    (typeof total !== 'number' && typeof totalPages !== 'number' && rows.length < PAGE);
                if (done) break;
            }
            return all;
        });
    }

    async getItemsLegacy() {
        // Legacy method for backward compatibility - returns all items
        return this.getAllItems();
    }

    /** Vendors that supply an item with supplier SKU / last price / lead time (needs suppliers.read + vendor_products flag). */
    async listItemVendors(itemId: string): Promise<any[]> {
        const res = await this.request(`/items/${encodeURIComponent(itemId)}/vendors`);
        const list = Array.isArray(res) ? res : res?.data;
        return Array.isArray(list) ? list : [];
    }

    async getItem(id: string) {
        return this.request(`/items/detail/${id}`);
    }

    /** Product 360 — stock, purchase history and sales history, composed by the API. */
    async getItem360<T = any>(id: string): Promise<T> {
        return this.request(`/products/${id}/360`);
    }

    /** HSN/SAC master search (proxied to Accounting). `unavailable: true` = fall back to free text. */
    async searchHsnSac(params: { q?: string; kind?: string; page?: number; page_size?: number } = {}) {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
        });
        const query = qs.toString();
        return this.request(`/hsn-sac${query ? `?${query}` : ''}`);
    }

    async createItem(dto: any) {
        return this.request('/items', {
            method: 'POST',
            body: JSON.stringify({ ...dto, org_id: this.orgId }),
        });
    }

    async updateItem(id: string, dto: any) {
        return this.request(`/items/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(dto),
        });
    }

    async deleteItem(id: string) {
        return this.request(`/items/${id}`, {
            method: 'DELETE',
        });
    }

    // Warehouses/Locations
    async getLocations() {
        return this.orgStaticCache.run(`locations|${this.orgId}`, () =>
            this.request(`/warehouses/${this.orgId}`),
        );
    }

    async getWarehouse(id: string) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/detail/${id}`, {
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            }
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error('Failed to load warehouse');
        return response.json();
    }

    async createWarehouse(dto: any) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
            body: JSON.stringify(dto),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'Failed to create warehouse' }));
            throw new Error(error.message);
        }
        return response.json();
    }

    async updateWarehouse(id: string, dto: any) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/${id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
            body: JSON.stringify(dto),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error('Failed to update warehouse');
        return response.json();
    }

    async deleteWarehouse(id: string) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            }
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'Failed to delete warehouse' }));
            throw new Error(error.message);
        }
        return response.json();
    }

    // Storage Locations
    async createLocation(warehouseId: string, dto: { name: string; code: string; location_type?: 'general' | 'zone' | 'aisle' | 'rack'; parent_location_id?: string | null }) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/${warehouseId}/locations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
            body: JSON.stringify(dto),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'Failed to create location' }));
            throw new Error(error.message);
        }
        return response.json();
    }

    async updateLocation(locationId: string, dto: { name?: string; code?: string; is_active?: boolean; location_type?: 'general' | 'zone' | 'aisle' | 'rack'; parent_location_id?: string | null }) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/locations/${locationId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
            body: JSON.stringify(dto),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'Failed to update location' }));
            throw new Error(error.message);
        }
        return response.json();
    }

    async deleteLocation(locationId: string) {
        const response = await fetch(`${this.inventoryOrigin}/v1/warehouses/locations/${locationId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: 'Failed to delete location' }));
            throw new Error(error.message);
        }
        return response.json();
    }

    // Stock Overview
    // Optional paging: backends that ignore these params return the full array.
    async getStockOverview(params?: { limit?: number; offset?: number; include_total?: boolean; owner?: string }): Promise<StockOverviewResponse> {
        const qs = new URLSearchParams();
        if (params?.limit !== undefined) qs.set('limit', String(params.limit));
        if (params?.offset !== undefined) qs.set('offset', String(params.offset));
        if (params?.include_total) qs.set('include_total', 'true');
        if (params?.owner) qs.set('owner', params.owner);
        const q = qs.toString();
        return this.request(`/stock-overview/${this.orgId}${q ? `?${q}` : ''}`);
    }

    // GL Inventory Valuation (from Accounting)
    async getGLInventoryValuation(): Promise<{ gl_balance: number; source: string }> {
        try {
            return await this.request(`/stock-overview/${this.orgId}/gl-valuation`);
        } catch {
            return { gl_balance: 0, source: 'unavailable' };
        }
    }

    // Adjustments
    async createAdjustment(dto: any) {
        return this.request('/adjust', {
            method: 'POST',
            body: JSON.stringify({ ...dto, org_id: this.orgId }),
        });
    }

    // Transfers
    async createTransfer(dto: any) {
        return this.request('/transfer', {
            method: 'POST',
            body: JSON.stringify({ ...dto, org_id: this.orgId }),
        });
    }

    // Ledger
    async getLedger(itemId: string) {
        return this.request(`/movements/${this.orgId}/${itemId}`);
    }

    async getItemSalesHistory(itemId: string): Promise<{
        item_id: string;
        total_quantity_sold: number;
        invoice_count: number;
        recent_movements: any[];
    }> {
        return this.request(`/items/${this.orgId}/${itemId}/sales-history`);
    }

    // Simple getItems for Master Catalog (if separate)
    async getCatalogItems() {
        const response = await fetch(`${this.coreOrigin}/v1/products/${this.orgId}`, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            }
        });
        await notifyQuotaExceeded(response);
        return response.json();
    }

    // ==================== Tax Codes (Core Backend) ====================

    /**
     * Fetch all active tax codes from Core Backend for the current org.
     * Endpoint: GET /v1/financials/tax-codes/:orgId
     */
    async getTaxCodes(): Promise<{ id: string; name: string; code?: string; rate: number; jurisdiction?: string }[]> {
        if (!this.orgId) throw new Error('OrgId not set');
        try {
            return await this.orgStaticCache.run(`tax-codes|${this.orgId}`, () => this.fetchTaxCodes());
        } catch (error) {
            // Thrown inside the cache run so a failed or partial read is never cached.
            if (error instanceof TaxCodesUnavailableError) return [];
            throw error;
        }
    }

    private async fetchTaxCodes(): Promise<{ id: string; name: string; code?: string; rate: number; jurisdiction?: string }[]> {
        const endpoint = `${this.coreOrigin}/v1/financials/tax-codes/${this.orgId}`;
        const rows: any[] = [];

        // Core pages this list (default 20, max 500): read every page so no code is missing.
        for (let page = 1, lastPage = 1; page <= lastPage; page++) {
            const response = await fetch(`${endpoint}?limit=500&page=${page}`, {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.accessToken}`,
                    'X-Tenant-Id': this.tenantId || '',
                    'X-Org-Id': this.orgId || '',
                },
            });
            await notifyQuotaExceeded(response);
            if (!response.ok) {
                console.error(`[InventoryService] Could not fetch tax codes from Core API (${response.status}) at ${endpoint}`);
                throw new TaxCodesUnavailableError();
            }
            const result: any = await response.json().catch(() => null);

            // Core API may return array or paginated object: { data: [...], meta: { last_page } }
            if (Array.isArray(result)) {
                rows.push(...result);
                break;
            }
            if (!Array.isArray(result?.data)) {
                console.error('[InventoryService] Unexpected tax codes payload shape from Core API', result);
                throw new TaxCodesUnavailableError();
            }
            rows.push(...result.data);
            lastPage = result.meta?.last_page ?? 1;
        }

        return rows
            .filter((row: any) => row && typeof row.id === 'string')
            .map((row: any) => ({
                id: row.id,
                name: row.name || row.code || 'Tax Code',
                code: row.code || undefined,
                rate: Number(row.rate ?? 0),
                jurisdiction: row.jurisdiction || undefined,
            }));
    }

    // ==================== Business Settings (Core Backend) ====================

    async getBusinessSettings() {
        if (!this.orgId) throw new Error('OrgId not set');
        const response = await fetch(`${this.coreOrigin}/v1/business-settings/${this.orgId}`, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error('Failed to fetch business settings');
        return response.json();
    }

    async getNumberingSettings() {
        if (!this.orgId) throw new Error('OrgId not set');
        const response = await fetch(`${this.coreOrigin}/v1/business-settings/${this.orgId}/numbering`, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error('Failed to fetch numbering settings');
        const json = await response.json();
        return json.data || json;
    }

    async getNextNumber(entityType: string) {
        if (!this.orgId) throw new Error('OrgId not set');
        const response = await fetch(`${this.coreOrigin}/v1/business-settings/${this.orgId}/numbering/${entityType}/next`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error(`Failed to generate next number for ${entityType}`);
        const json = await response.json();
        return json.data || json;
    }

    async checkSkuAvailable(sku: string, excludeItemId?: string): Promise<{ sku: string; available: boolean; suggestedSku?: string }> {
        if (!this.orgId) throw new Error('OrgId not set');
        const params = new URLSearchParams({ sku });
        if (excludeItemId) params.append('exclude_item_id', excludeItemId);
        return this.request(`/items/${this.orgId}/check-sku?${params.toString()}`);
    }

    // ==================== Settings ====================

    async getSettings() {
        return this.orgStaticCache.run(`settings|${this.orgId}`, () =>
            this.request(`/settings/${this.orgId}`),
        );
    }

    async createUom(name: string, abbreviation: string) {
        return this.request(`/settings/${this.orgId}/uoms`, {
            method: 'POST',
            body: JSON.stringify({ name, abbreviation }),
        });
    }

    async deleteUom(id: string) {
        return this.request(`/settings/${this.orgId}/uoms/${id}`, {
            method: 'DELETE',
        });
    }

    async createCategory(name: string, description?: string, parentId?: string, iconUrl?: string, color?: string) {
        const body: Record<string, any> = { name };
        if (description) body.description = description;
        if (parentId) body.parent_id = parentId;
        if (iconUrl) body.icon_url = iconUrl;
        if (color) body.color = color;
        return this.request(`/settings/${this.orgId}/categories`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
    }

    async updateCategory(id: string, data: { name?: string; description?: string; parent_id?: string | null; icon_url?: string | null; image_url?: string | null; banner_url?: string | null; color?: string | null; sort_order?: number; slug?: string; meta_title?: string | null; meta_description?: string | null; banner_alt?: string | null; metadata?: CategoryMetadata | null }) {
        return this.request(`/settings/${this.orgId}/categories/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    }

    async deleteCategory(id: string) {
        return this.request(`/settings/${this.orgId}/categories/${id}`, {
            method: 'DELETE',
        });
    }

    // ==================== Property Units (submodule:inventory:property_units) ====================

    /** Bulk-create unit items on a tower (child category). */
    async generateUnits(categoryId: string, dto: GenerateUnitsDto): Promise<GenerateUnitsResult> {
        // Backend contract: `pattern` (not numbering_pattern), integer stacks,
        // and absent (not null) optional stack attributes.
        const stacks = dto.stacks.map((s) => {
            const out: Record<string, any> = { stack: Number.parseInt(String(s.stack), 10) };
            for (const key of ['bedrooms', 'area_sqft', 'view', 'price'] as const) {
                if (s[key] !== null && s[key] !== undefined && s[key] !== '') out[key] = s[key];
            }
            return out;
        });
        const body: Record<string, any> = {
            floor_from: dto.floor_from,
            floor_to: dto.floor_to,
            stacks,
        };
        if (dto.units_per_floor) body.units_per_floor = dto.units_per_floor;
        if (dto.numbering_pattern) body.pattern = dto.numbering_pattern;
        if (dto.sku_prefix) body.sku_prefix = dto.sku_prefix;
        const res = await this.request(`/property/${this.orgId}/towers/${categoryId}/units/generate`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
        // Units are items — the cached reference catalog is now stale too.
        this.orgStaticCache.invalidate(`items|${this.orgId}`);
        return { created: Number(res?.created) || 0, skipped: Number(res?.skipped) || 0 };
    }

    /** Tower counts + unit grid for a project (root) or a single tower. */
    async getCategoryAvailability(categoryId: string): Promise<ProjectAvailability> {
        const res = await this.request(`/property/${this.orgId}/projects/${categoryId}/availability`);
        // Backend nests tower counts under `counts`; the UI reads them flat.
        const towers = (Array.isArray(res?.towers) ? res.towers : []).map((t: any) => ({
            category_id: t?.category_id,
            name: t?.name,
            ...toCounts(t?.counts ?? t),
        }));
        const units = (Array.isArray(res?.units) ? res.units : []).map((u: any) => ({
            ...u,
            stack: u?.stack === null || u?.stack === undefined ? '' : String(u.stack),
        }));
        const out: ProjectAvailability = { towers, units };
        if (res?.totals && typeof res.totals === 'object') out.totals = toCounts(res.totals);
        return out;
    }

    /**
     * Set (or clear with null) a unit's manual status. Blocked / cancelled /
     * unavailable win over the stock- and reservation-derived status.
     */
    async setUnitStatusOverride(
        itemId: string,
        override: UnitStatusOverride | null,
        reason?: string | null,
    ): Promise<UnitStatusOverrideResult> {
        const body: Record<string, any> = { override };
        const trimmed = typeof reason === 'string' ? reason.trim() : '';
        if (override && trimmed) body.reason = trimmed;
        const res = await this.request(`/property/${this.orgId}/units/${itemId}/status`, {
            method: 'PATCH',
            body: JSON.stringify(body),
        });
        // The override lives on the item's attributes — the cached catalog is stale.
        this.orgStaticCache.invalidate(`items|${this.orgId}`);
        return res;
    }

    /**
     * A developer (Core partner) shaped for the project views. The primary
     * contact comes from the partner's contacts; if that list is not readable
     * the card still renders without it.
     */
    async getDeveloper(partnerId: string): Promise<DeveloperProfile> {
        if (!this.orgId) throw new Error('OrgId not set');
        const id = encodeURIComponent(partnerId);
        const [p, contacts] = await Promise.all([
            this.crossServiceGet(`${this.coreOrigin}/v1/partners/details/${id}`),
            this.crossServiceGet(`${this.coreOrigin}/v1/partners/${id}/contacts?org_id=${encodeURIComponent(this.orgId)}`)
                .catch(() => null),
        ]);
        const list: any[] = Array.isArray(contacts) ? contacts : Array.isArray(contacts?.data) ? contacts.data : [];
        const primary = list.find((c) => c?.is_primary) || list[0] || null;
        return toDeveloperProfile(p, primary);
    }

    /** Customer partners from Core (single partner master) that can own stock; search is server-side. */
    async searchOwnerPartners(search?: string): Promise<OwnerPartner[]> {
        if (!this.orgId) throw new Error('OrgId not set');
        const qs = new URLSearchParams({ type: 'customer', limit: '50' });
        if (search) qs.set('search', search);
        const res = await this.crossServiceGet(`${this.coreOrigin}/v1/partners/${this.orgId}?${qs.toString()}`);
        const list = res?.data || (Array.isArray(res) ? res : []);
        return (Array.isArray(list) ? list : [])
            .filter((p: PartnerRow) => p && p.id)
            .map((p: PartnerRow): OwnerPartner => ({ id: String(p.id), name: String(p.name || p.display_name || p.id), email: p.email ?? null }));
    }

    /** One Core partner by id (the name behind a stored owner_customer_id). */
    async getOwnerPartner(partnerId: string): Promise<OwnerPartner | null> {
        const res = await this.crossServiceGet(`${this.coreOrigin}/v1/partners/details/${encodeURIComponent(partnerId)}`);
        const p: PartnerRow | undefined = res?.data ?? res;
        return p?.id ? { id: String(p.id), name: String(p.name || p.display_name || p.id), email: p.email ?? null } : null;
    }

    /**
     * Core partners playing the developer or property-owner role, each tagged
     * with its role. Developers are required (errors propagate); the
     * property-owner lookup is best-effort so an older Core that rejects the
     * type still lists developers. A partner returned by both is a developer.
     */
    async searchDevelopers(search?: string): Promise<DeveloperOption[]> {
        if (!this.orgId) throw new Error('OrgId not set');
        const fetchRole = async (role: DeveloperRole) => {
            const qs = new URLSearchParams({ type: role, limit: '100' });
            if (search) qs.set('search', search);
            const res = await this.crossServiceGet(`${this.coreOrigin}/v1/partners/${this.orgId}?${qs.toString()}`);
            const list = res?.data || (Array.isArray(res) ? res : []);
            return (Array.isArray(list) ? list : [])
                .filter((p: any) => p && p.id)
                .map((p: any): DeveloperOption => ({ id: String(p.id), name: String(p.name || p.display_name || p.id), role }));
        };
        const [developers, owners] = await Promise.all([
            fetchRole('developer'),
            fetchRole('property_owner').catch((): DeveloperOption[] => []),
        ]);
        const seen = new Set(developers.map((d) => d.id));
        return [...developers, ...owners.filter((o) => !seen.has(o.id))];
    }

    /**
     * Org users who can be assigned as agents on a project, tower or unit.
     * Reads Core's directory search and keeps only Core users: People Connect
     * entries in the same response carry person ids, which are not user ids.
     */
    async searchOrgUsers(search?: string): Promise<AgentOption[]> {
        if (!this.orgId) throw new Error('OrgId not set');
        const qs = new URLSearchParams({ org_id: this.orgId, limit: '50' });
        const q = (search || '').trim();
        if (q) qs.set('q', q);
        const res = await this.crossServiceGet(`${this.coreOrigin}/v1/directory/search?${qs.toString()}`);
        const list = res?.data || (Array.isArray(res) ? res : []);
        return (Array.isArray(list) ? list : [])
            .filter((e: any) => e && e.id && (!e.source || e.source === 'core_user'))
            .map((e: any): AgentOption => ({
                id: String(e.id),
                name: String(e.full_name || e.email || e.id),
                detail: e.email ? String(e.email) : undefined,
            }));
    }

    /**
     * Teams for agent assignment. CRM's lead-assignment engine resolves
     * assigned_team_ids as People Connect department ids, so that is the
     * source. Errors propagate (e.g. 403 without departments.read) so the
     * caller can fall back to entering ids.
     */
    async listTeams(): Promise<AgentOption[]> {
        const origin = this.crossServiceOrigin('VITE_SO360_PEOPLE_API', 'people', 3015);
        const res = await this.crossServiceGet(`${origin}/departments?limit=100`);
        const list = res?.data || (Array.isArray(res) ? res : []);
        return (Array.isArray(list) ? list : [])
            .filter((d: any) => d && d.id)
            .map((d: any): AgentOption => ({
                id: String(d.id),
                name: String(d.name || d.code || d.id),
                detail: d.code ? String(d.code) : undefined,
            }));
    }

    /**
     * Update a developer's G1 profile fields on the Core partner. Only fields
     * with a non-blank value are sent, so an untouched field is left as is.
     */
    async updateDeveloper(partnerId: string, patch: DeveloperUpdate) {
        if (!this.orgId) throw new Error('OrgId not set');
        const body: Record<string, string> = {};
        (['website', 'logo_url', 'status', 'account_manager_user_id'] as const).forEach((k) => {
            const v = patch[k];
            if (typeof v === 'string' && v.trim()) body[k] = v.trim();
        });
        return this.crossServicePatch(`${this.coreOrigin}/v1/partners/${encodeURIComponent(partnerId)}`, body);
    }

    /** A unit's own agent/team override (item custom_attributes). */
    async getUnitAllocation(itemId: string): Promise<UnitAllocation> {
        const res = await this.getItem(itemId);
        const item = res?.data || res || {};
        const attrs = item?.custom_attributes || {};
        const ids = (v: unknown): string[] | null =>
            Array.isArray(v) && v.length ? v.filter((x): x is string => typeof x === 'string' && !!x) : null;
        return { assigned_user_ids: ids(attrs.assigned_user_ids), assigned_team_ids: ids(attrs.assigned_team_ids) };
    }

    /**
     * Save a unit's agent/team override. PATCH /items replaces
     * custom_attributes, so the current attributes are re-read and merged.
     */
    async setUnitAllocation(itemId: string, alloc: UnitAllocation) {
        const res = await this.getItem(itemId);
        const item = res?.data || res || {};
        const attrs = item?.custom_attributes && typeof item.custom_attributes === 'object' ? item.custom_attributes : {};
        const out = await this.updateItem(itemId, {
            custom_attributes: {
                ...attrs,
                assigned_user_ids: alloc.assigned_user_ids?.length ? alloc.assigned_user_ids : null,
                assigned_team_ids: alloc.assigned_team_ids?.length ? alloc.assigned_team_ids : null,
            },
        });
        this.orgStaticCache.invalidate(`items|${this.orgId}`);
        return out;
    }

    // ==================== Category Channel Visibility ====================

    async getCategoryChannels(categoryId?: string) {
        const query = categoryId ? `?category_id=${categoryId}` : '';
        return this.request(`/settings/${this.orgId}/category-channels${query}`);
    }

    async setCategoryChannels(
        categoryId: string,
        channels: { channel: string; is_visible: boolean; sort_order?: number; label_override?: string | null }[],
        applyToChildren = false,
    ) {
        return this.request(`/settings/${this.orgId}/categories/${categoryId}/channels`, {
            method: 'PUT',
            body: JSON.stringify({ channels, apply_to_children: applyToChildren }),
        });
    }

    // ==================== Attribute Definitions ====================

    async getAttributeDefinitions(categoryId?: string) {
        const query = categoryId ? `?category_id=${categoryId}` : '';
        return this.request(`/settings/${this.orgId}/attribute-definitions${query}`);
    }

    async createAttributeDefinition(dto: {
        category_id?: string | null;
        attribute_key: string;
        attribute_label: string;
        attribute_type: 'text' | 'number' | 'currency' | 'select' | 'multi_select' | 'date' | 'boolean' | 'radio' | 'textarea' | 'file';
        options?: { value: string; label: string }[];
        unit?: string;
        description?: string;
        is_required?: boolean;
        sort_order?: number;
        min_value?: number | null;
        max_value?: number | null;
    }) {
        return this.request(`/settings/${this.orgId}/attribute-definitions`, {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    async updateAttributeDefinition(id: string, dto: Partial<{
        category_id?: string | null;
        attribute_label: string;
        attribute_type: 'text' | 'number' | 'currency' | 'select' | 'multi_select' | 'date' | 'boolean' | 'radio' | 'textarea' | 'file';
        options?: { value: string; label: string }[];
        unit?: string;
        description?: string;
        is_required?: boolean;
        sort_order?: number;
        min_value?: number | null;
        max_value?: number | null;
    }>) {
        return this.request(`/settings/${this.orgId}/attribute-definitions/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(dto),
        });
    }

    async deleteAttributeDefinition(id: string) {
        return this.request(`/settings/${this.orgId}/attribute-definitions/${id}`, {
            method: 'DELETE',
        });
    }

    // ==================== Default Logic Settings ====================

    async getOrgDefaultLogic(): Promise<{
        allow_negative_stock: boolean;
        auto_approve_transfers: boolean;
        allow_backdated_transactions?: boolean;
        backdate_max_days?: number;
        allow_future_dated_transactions?: boolean;
        asn_over_receipt_tolerance_pct?: number;
    }> {
        return this.request(`/settings/${this.orgId}/org-defaults`);
    }

    async updateOrgDefaultLogic(dto: {
        allow_negative_stock?: boolean;
        auto_approve_transfers?: boolean;
        allow_backdated_transactions?: boolean;
        backdate_max_days?: number;
        allow_future_dated_transactions?: boolean;
        asn_over_receipt_tolerance_pct?: number;
    }) {
        return this.request(`/settings/${this.orgId}/org-defaults`, {
            method: 'PATCH',
            body: JSON.stringify(dto),
        });
    }

    // ==================== Movement History ====================

    async getAdjustmentHistory(itemId?: string) {
        const query = itemId ? `?item_id=${itemId}` : '';
        return this.request(`/adjustments/${this.orgId}${query}`);
    }

    /** Movement register list with server-side filters (migration 042 fields). */
    async getMovements(filters?: {
        item_id?: string;
        warehouse_id?: string;
        project_id?: string;
        work_order_id?: string;
        source_type?: string;
        reference_number?: string;
        movement_type?: string;
        owner?: string;
        date_from?: string;
        date_to?: string;
        limit?: number;
        offset?: number;
    }): Promise<{ data: any[]; total: number; limit: number; offset: number; has_more: boolean }> {
        const query = new URLSearchParams();
        for (const [k, v] of Object.entries(filters || {})) {
            if (v) query.append(k, String(v));
        }
        const qs = query.toString();
        const res: any = await this.request(`/movements/${this.orgId}${qs ? `?${qs}` : ''}`);
        // The register route returns a paginated envelope; older deployments
        // return a bare array, so accept both.
        if (Array.isArray(res)) {
            return { data: res, total: res.length, limit: res.length, offset: 0, has_more: false };
        }
        const rows = Array.isArray(res?.data) ? res.data : [];
        return {
            data: rows,
            total: Number(res?.total ?? rows.length),
            limit: Number(res?.limit ?? rows.length),
            offset: Number(res?.offset ?? 0),
            has_more: Boolean(res?.has_more),
        };
    }

    /** Live available balance for one item in one (optional) warehouse. */
    async getStockAvailability(itemId: string, warehouseId?: string): Promise<{
        item_id: string;
        available?: number;
        total_quantity?: number;
        [key: string]: any;
    }> {
        const query = warehouseId ? `?warehouse_id=${warehouseId}` : '';
        return this.request(`/stock/availability/${this.orgId}/${itemId}${query}`);
    }

    /**
     * Cross-service lookups for the movement register's Allocation section.
     * Origins resolve the same way as this service's own base URL: shell-injected
     * window var → build-time env → prod path → localhost dev port.
     */
    private crossServiceOrigin(winKey: string, prodPath: string, devPort: number): string {
        const win = typeof window !== 'undefined' ? (window as any) : undefined;
        const isNeonbeeHost =
            typeof window !== 'undefined' &&
            (window.location.hostname === 'neonbee.app' ||
                window.location.hostname.endsWith('.neonbee.app'));
        const origin =
            (win && win[winKey]) ||
            CROSS_SERVICE_BUILD_ENV[winKey] ||
            (isNeonbeeHost ? `https://api.neonbee.app/${prodPath}` : `http://localhost:${devPort}`);
        return String(origin).replace(/\/$/, '');
    }

    private async crossServicePatch(url: string, body: unknown) {
        const response = await fetch(url, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
            body: JSON.stringify(body),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        return response.json().catch(() => null);
    }

    private async crossServiceGet(url: string) {
        const response = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': this.orgId || '',
            },
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        return response.json();
    }

    /**
     * Projects a stock movement may be allocated to.
     *
     * Closed work cannot receive new material, so completed/cancelled/archived
     * projects are dropped here rather than being offered and then rejected by
     * the backend's assertLinkedEntitiesActive check.
     *
     * Errors propagate. Swallowing them here made an unreachable Projects module
     * indistinguishable from an org with no open projects, and the UI told the
     * user "No active projects available" — a factual claim it could not make.
     * The caller is responsible for keeping the form usable when this rejects.
     */
    async searchProjects(search?: string): Promise<any[]> {
        const origin = this.crossServiceOrigin('VITE_SO360_PROJECTS_API', 'projects', 3010);
        const qs = new URLSearchParams({ limit: '50' });
        if (search) qs.append('search', search);
        const res = await this.crossServiceGet(`${origin}/projects?${qs.toString()}`);
        const list = res?.data || res?.projects || (Array.isArray(res) ? res : []);
        return (Array.isArray(list) ? list : []).filter(
            (p: any) => !CLOSED_PROJECT_STATUSES.has(String(p?.status || '').toLowerCase()),
        );
    }

    /**
     * Manufacturing orders open enough to consume material. Completed and
     * cancelled orders are excluded for the same reason as closed projects.
     * Errors propagate, for the same reason as searchProjects.
     */
    async searchWorkOrders(): Promise<any[]> {
        const origin = this.crossServiceOrigin('VITE_SO360_MANUFACTURING_API', 'manufacturing', 3034);
        const res = await this.crossServiceGet(`${origin}/v1/manufacturing/orders`);
        const list = res?.data || (Array.isArray(res) ? res : []);
        return (Array.isArray(list) ? list : []).filter(
            (w: any) => !CLOSED_WORK_ORDER_STATUSES.has(String(w?.status || '').toLowerCase()),
        );
    }

    async getTransferHistory(itemId?: string) {
        const query = itemId ? `?item_id=${itemId}` : '';
        return this.request(`/transfers/${this.orgId}${query}`);
    }

    // ==================== Product Lifecycle ====================

    async getOnlineProducts() {
        return this.request(`/items/${this.orgId}/online`);
    }

    async transitionLifecycle(itemId: string, transitionCode: string, comment?: string) {
        return this.request(`/items/${itemId}/lifecycle/transition`, {
            method: 'POST',
            body: JSON.stringify({ transition_code: transitionCode, comment }),
        });
    }

    async getLifecycleGates(itemId: string) {
        return this.request(`/items/${itemId}/lifecycle/gates`);
    }

    // ==================== Bulk Import ====================

    async bulkImportParseCsv(orgId: string, file: File): Promise<any> {
        const form = new FormData();
        form.append('file', file);
        const response = await fetch(`${this.inventoryOrigin}/v1/bulk-import/${orgId}/parse-csv`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': orgId,
            },
            body: form,
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const err = await response.json().catch(() => ({ message: 'Failed to parse CSV' }));
            throw new Error(err.message || 'Failed to parse CSV');
        }
        return response.json();
    }

    async bulkImportUploadImages(orgId: string, files: File[]): Promise<any> {
        const form = new FormData();
        files.forEach(f => form.append('images', f));
        const response = await fetch(`${this.inventoryOrigin}/v1/bulk-import/${orgId}/upload-images`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': orgId,
            },
            body: form,
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const err = await response.json().catch(() => ({ message: 'Failed to upload images' }));
            throw new Error(err.message || 'Failed to upload images');
        }
        return response.json();
    }

    async bulkImportCommit(orgId: string, rows: any[]): Promise<any> {
        const response = await fetch(`${this.inventoryOrigin}/v1/bulk-import/${orgId}/commit`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.accessToken}`,
                'X-Tenant-Id': this.tenantId || '',
                'X-Org-Id': orgId,
            },
            body: JSON.stringify({ rows }),
        });
        await notifyQuotaExceeded(response);
        if (!response.ok) {
            const err = await response.json().catch(() => ({ message: 'Import failed' }));
            throw new Error(err.message || 'Import failed');
        }
        return response.json();
    }
}

export const inventoryService = new InventoryService();
