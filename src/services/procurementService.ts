import { inventoryService } from './inventoryService';
import { notifyQuotaExceeded } from './quotaExceeded';

class ProcurementService {
    private readonly origin: string;
    private readonly baseUrl: string;

    constructor() {
        const win = typeof window !== 'undefined' ? (window as any) : undefined;
        /* v8 ignore next -- import.meta.env is always present under Vite/vitest; the `|| {}` only guards non-Vite bundlers and is unreachable in tests */
        // Bare `import.meta.env`, never `(import.meta as any)?.env`: the
        // optional chain compiles to `import.meta?.env`, which Vite does not
        // pattern-match, so the build-time env vanished and this fell through
        // to the localhost dev port in production.
        const env = (import.meta as any).env || {};
        const resolved =
            (win && win.VITE_SO360_INVENTORY_API) ||
            env.VITE_SO360_INVENTORY_API ||
            env.VITE_API_BASE_URL ||
            'http://localhost:3006';
        this.origin = String(resolved).replace(/\/$/, '');
        this.baseUrl = `${this.origin}/v1/procurement`;
    }

    private async request(endpoint: string, options: RequestInit = {}) {
        const orgId = inventoryService.getOrgId();
        const response = await fetch(`${this.baseUrl}${endpoint}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${(inventoryService as any).accessToken}`,
                'X-Tenant-Id': (inventoryService as any).tenantId || '',
                'X-Org-Id': orgId || '',
                ...options.headers,
            },
        });
        await notifyQuotaExceeded(response);

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({ message: 'API Request failed' }));
            const rawMsg = errorBody.message;
            const msg = Array.isArray(rawMsg) ? rawMsg.join(', ') : (rawMsg || 'API Request failed');
            // Carry the HTTP status so callers can distinguish an expected 403
            // (missing permission) from a genuine server/network failure.
            throw Object.assign(new Error(msg), { status: response.status, fieldErrors: errorBody.field_errors ?? undefined });
        }

        return response.json();
    }

    // Purchase Requisitions
    async getPRs() {
        return this.request(`/pr/${inventoryService.getOrgId()}`);
    }

    async createPR(dto: any) {
        return this.request('/pr', {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    async getPRDetail(id: string) {
        return this.request(`/pr/detail/${id}`);
    }

    async approvePR(id: string, approvalDto: any) {
        return this.request(`/pr/${id}/approve`, {
            method: 'PATCH',
            body: JSON.stringify(approvalDto),
        });
    }

    async getConversionPayload(prId: string) {
        return this.request(`/pr/${prId}/convert-to-po`, { method: 'POST' });
    }

    async closePR(prId: string) {
        return this.request(`/pr/${prId}/close`, { method: 'PATCH' });
    }

    async deletePR(prId: string) {
        return this.request(`/pr/${prId}`, { method: 'DELETE' });
    }

    // Purchase Orders
    /**
     * Without `opts` the bare list is returned (unchanged). With `opts` the BE
     * is asked for a page with `include_total`; an older BE ignores the params
     * and answers with the bare array.
     */
    async getPOs(opts?: { limit: number; offset: number; search?: string }) {
        if (!opts) return this.request(`/po/${inventoryService.getOrgId()}`);
        const qs = new URLSearchParams({ include_total: 'true', limit: String(opts.limit), offset: String(opts.offset) });
        if (opts.search && opts.search.trim()) qs.set('search', opts.search.trim());
        return this.request(`/po/${inventoryService.getOrgId()}?${qs.toString()}`);
    }

    async createPO(dto: any) {
        return this.request('/po', {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    async getPODetail(id: string) {
        return this.request(`/po/detail/${id}`);
    }

    async updatePOStatus(id: string, dto: { status: string; reason?: string }) {
        return this.request(`/po/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify(dto),
        });
    }

    /** Record the vendor's response to a sent purchase order. */
    async acknowledgePO(id: string, dto: {
        acknowledgement_status: 'accepted' | 'partially_accepted' | 'delayed' | 'rejected';
        promised_delivery_date?: string;
        acknowledged_by?: string;
        acknowledgement_note?: string;
    }) {
        return this.request(`/po/${id}/acknowledge`, {
            method: 'PATCH',
            body: JSON.stringify(dto),
        });
    }

    // Goods Receipt
    async createGRN(dto: any) {
        return this.request('/grn', {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    async getGRNs() {
        return this.request(`/grn/${inventoryService.getOrgId()}`);
    }

    async getGRNDetail(id: string) {
        return this.request(`/grn/detail/${id}`);
    }

    // ── Sales demand (CRM sales orders → requisitions) ──────────────

    /** Confirmed customer orders netted against stock and open POs. */
    async getSalesDemand(filters: { only_short?: boolean; sales_order_id?: string } = {}) {
        const qs = new URLSearchParams();
        if (filters.only_short) qs.append('only_short', 'true');
        if (filters.sales_order_id) qs.append('sales_order_id', filters.sales_order_id);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return this.request(`/sales-demand/${inventoryService.getOrgId()}${suffix}`);
    }

    /** Raise a requisition covering a sales order's shortfall. */
    async raiseRequisitionForSalesOrder(salesOrderId: string, dto: Record<string, any> = {}) {
        return this.request(`/sales-demand/${salesOrderId}/requisition`, {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    // PR submit / return for clarification
    async submitPR(id: string) {
        return this.request(`/pr/${id}/submit`, { method: 'PATCH' });
    }

    /** Edit a draft or returned requisition (header + existing line quantity/price). */
    async updatePR(id: string, dto: Record<string, any>) {
        return this.request(`/pr/${id}`, { method: 'PATCH', body: JSON.stringify(dto) });
    }

    async returnPR(id: string, reason: string) {
        return this.request(`/pr/${id}/return`, { method: 'PATCH', body: JSON.stringify({ reason }) });
    }

    // Shared procurement exception queue (demand intake, coverage variance, ...)
    async getExceptions(filters: { kind?: string; status?: string } = {}) {
        const qs = new URLSearchParams();
        if (filters.kind) qs.append('kind', filters.kind);
        if (filters.status) qs.append('status', filters.status);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return this.request(`/exceptions/${inventoryService.getOrgId()}${suffix}`);
    }

    async assignException(id: string, personId: string) {
        return this.request(`/exceptions/${id}/assign`, { method: 'PATCH', body: JSON.stringify({ person_id: personId }) });
    }

    async retryException(id: string) {
        return this.request(`/exceptions/${id}/retry`, { method: 'POST' });
    }

    async resolveException(id: string, resolution: string) {
        return this.request(`/exceptions/${id}/resolve`, { method: 'PATCH', body: JSON.stringify({ resolution }) });
    }

    // Demand coverage + consolidation (Procurement Flow 02)
    async getCoverage(filters: { pr_id?: string; status?: string; stale?: boolean } = {}) {
        const qs = new URLSearchParams();
        if (filters.pr_id) qs.append('pr_id', filters.pr_id);
        if (filters.status) qs.append('status', filters.status);
        if (filters.stale !== undefined) qs.append('stale', String(filters.stale));
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return this.request(`/coverage/${inventoryService.getOrgId()}${suffix}`);
    }

    async recalculateCoverage(prLineIds: string[]) {
        return this.request('/coverage/recalculate', { method: 'POST', body: JSON.stringify({ pr_line_ids: prLineIds }) });
    }

    async decideCoverage(prLineId: string, dto: { decision: string; split?: Record<string, number>; reason?: string }) {
        return this.request(`/coverage/${prLineId}/decision`, { method: 'POST', body: JSON.stringify(dto) });
    }

    async getCoverageSettings() {
        return this.request(`/coverage-settings/${inventoryService.getOrgId()}`);
    }

    async updateCoverageSettings(dto: Record<string, any>) {
        return this.request(`/coverage-settings/${inventoryService.getOrgId()}`, { method: 'PATCH', body: JSON.stringify(dto) });
    }

    async getConsolidationCandidates() {
        return this.request(`/consolidation/${inventoryService.getOrgId()}/candidates`);
    }

    async createConsolidationGroup(dto: { pr_line_ids: string[]; allocations?: Array<{ pr_line_id: string; qty: number }>; override_reason?: string }) {
        const path = dto.override_reason ? '/consolidation/groups/override' : '/consolidation/groups';
        return this.request(path, { method: 'POST', body: JSON.stringify(dto) });
    }

    /** The paper trail around any procurement document. */
    async getDocumentTrace(type: 'pr' | 'rfq' | 'po' | 'grn' | 'inspection' | 'invoice' | 'return', id: string) {
        return this.request(`/trace/${inventoryService.getOrgId()}/${type}/${id}`);
    }

    // Vendor Invoices
    async createVendorInvoice(dto: {
        vendor_id: string;
        invoice_number: string;
        invoice_date: string;
        due_date?: string;
        total_amount: number;
        /** Value before GST; with the components below, total_amount = taxable + GST (Pulse c55520ce). */
        taxable_amount?: number;
        cgst_rate?: number;
        cgst_amount?: number;
        sgst_rate?: number;
        sgst_amount?: number;
        igst_rate?: number;
        igst_amount?: number;
        /** Signed round off; total_amount = taxable + GST + round_off (Pulse ff4a616f). */
        round_off?: number;
        po_id?: string;
        attachment_url?: string;
        tax_code_id?: string;
        tax_rate?: number;
        no_tax?: boolean;
        /** Multi-line invoice (Pulse 4ab4225d, flag submodule:inventory:vendor_invoice_lines). Totals and GST are computed server-side. */
        lines?: Array<Record<string, any>>;
        supply_type?: 'intra' | 'inter';
    }) {
        return this.request('/vendor-invoice', {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    /** One invoice with its lines (an implicit line for invoices made before multi-line support). */
    async getVendorInvoiceDetail(invoiceId: string) {
        return this.request(`/vendor-invoices/detail/${encodeURIComponent(invoiceId)}`);
    }

    /** Replace the lines of an invoice while its Accounting bill is editable; rejects with status 409 afterwards. */
    async updateVendorInvoice(invoiceId: string, dto: Record<string, any>) {
        return this.request(`/vendor-invoices/${encodeURIComponent(invoiceId)}`, {
            method: 'PUT',
            body: JSON.stringify(dto),
        });
    }

    /** CGST+SGST vs IGST from org state vs vendor state; supply_type is null when either is unknown. */
    async getVendorInvoiceSupplyContext(vendorId: string): Promise<{ supply_type: 'intra' | 'inter' | null; org_state_code: string | null; vendor_state_code: string | null }> {
        return this.request(`/vendor-invoices/supply-context?vendor_id=${encodeURIComponent(vendorId)}`);
    }

    /** Postable accounts for a line, grouped by type/subtype (needs vendor_invoices.create, not accounts.read). */
    async getBillLineAccountOptions(search?: string): Promise<{ groups: Array<{ label: string; options: Array<{ id: string; code: string | null; name: string }> }>; total: number }> {
        const qs = search ? `?search=${encodeURIComponent(search)}` : '';
        return this.request(`/vendor-invoices/account-options${qs}`);
    }

    /** Retry the Accounting bill for a saved vendor invoice (idempotent server-side, Pulse aaf2b5d2). */
    async retryVendorInvoiceAccounting(invoiceId: string) {
        return this.request(`/vendor-invoices/${encodeURIComponent(invoiceId)}/sync-accounting`, {
            method: 'POST',
            body: JSON.stringify({}),
        });
    }

    // Analytics
    async getAnalytics() {
        return this.request(`/analytics/${inventoryService.getOrgId()}`);
    }

    // Opening Balance
    async createOpeningBalance(dto: {
        vendor_id?: string;
        vendor_name?: string;
        po_number?: string;
        grn_number?: string;
        effective_date?: string;
        note?: string;
        owner_customer_id?: string;
        items: Array<{ item_id: string; warehouse_id: string; quantity: number; unit_cost: number }>;
    }) {
        return this.request('/opening-balance', {
            method: 'POST',
            body: JSON.stringify(dto),
        });
    }

    async getUnlinkedMovements() {
        return this.request(`/unlinked-movements/${inventoryService.getOrgId()}`);
    }
}

export const procurementService = new ProcurementService();
