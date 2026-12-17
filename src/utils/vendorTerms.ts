/**
 * Supplier terms for an (item, vendor) pair, read from
 * GET /inventory/items/:id/vendors and used to prefill PO / RFQ lines
 * (Pulse e42a8604, gap of 66ad4e77 criterion 8). Requires the flag
 * submodule:inventory:vendor_products and suppliers.read; callers treat any
 * failure as "no terms" so a missing flag or permission never blocks a line.
 */
export { VENDOR_PRODUCTS_FLAG, isVendorProductsEnabled } from './vendorSpecs';

export interface VendorTerms {
    vendor_sku: string | null;
    price: number | null;
    lead_time_days: number | null;
}

/** Terms of one vendor out of the rows the API returned; null when the vendor does not supply the item or has no usable value. */
export function termsForVendor(rows: unknown, vendorId: string): VendorTerms | null {
    if (!vendorId || !Array.isArray(rows)) return null;
    const row = rows.find((r: any) => r && String(r.vendor_id) === String(vendorId));
    if (!row) return null;
    const price = Number(row.last_price);
    const lead = Number(row.lead_time_days);
    const sku = typeof row.vendor_sku === 'string' ? row.vendor_sku.trim() : '';
    const terms: VendorTerms = {
        vendor_sku: sku || null,
        price: row.last_price != null && Number.isFinite(price) && price > 0 ? price : null,
        lead_time_days: row.lead_time_days != null && Number.isFinite(lead) && lead >= 0 ? lead : null,
    };
    return terms.vendor_sku || terms.price != null || terms.lead_time_days != null ? terms : null;
}

export const supplierSkuNote = (sku: string) => `Supplier SKU: ${sku}`;

export interface PrefillFields {
    /** line field holding the price, e.g. unit_price or target_unit_price */
    priceField: string;
    /** line field holding free text; omitted when the form has none */
    descField?: string;
}

/**
 * Apply fetched terms to a line without clobbering anything the user typed.
 * Auto-applied values are remembered (`_auto`) so a later vendor change can
 * replace or revert them, while a hand-edited price/description is never touched.
 * `key` records which vendor:item the terms belong to, so it is applied once.
 */
export function applyVendorTerms<L extends Record<string, any>>(
    line: L,
    terms: VendorTerms | null,
    key: string,
    f: PrefillFields,
): L {
    const next: Record<string, any> = { ...line, _termsKey: key, _terms: terms };
    const auto = { ...(line._auto || {}) } as { price?: number; basePrice?: any; desc?: string };

    // price: user edits (_priceTouched) always win; PR-sourced estimates are kept
    const hasPrNumber = !!line.pr_line_id && Number(line[f.priceField]) > 0 && auto.price === undefined;
    const priceIsAuto = auto.price !== undefined && Number(line[f.priceField]) === auto.price;
    if (!line._priceTouched && !hasPrNumber) {
        if (terms?.price != null) {
            if (auto.price === undefined) auto.basePrice = line[f.priceField];
            next[f.priceField] = terms.price;
            auto.price = terms.price;
        } else if (priceIsAuto) {
            next[f.priceField] = auto.basePrice ?? '';
            delete auto.price;
            delete auto.basePrice;
        }
    }

    if (f.descField) {
        const current = String(line[f.descField] ?? '');
        const descIsAuto = auto.desc !== undefined && current === auto.desc;
        if (terms?.vendor_sku && (current === '' || descIsAuto)) {
            const note = supplierSkuNote(terms.vendor_sku);
            next[f.descField] = note;
            auto.desc = note;
        } else if (!terms?.vendor_sku && descIsAuto) {
            next[f.descField] = '';
            delete auto.desc;
        }
    }
    next._auto = auto;
    return next as L;
}

/** One-line summary shown under a prefilled line. */
export function describeTerms(terms: VendorTerms | null, formatCurrency: (n: number) => string): string | null {
    if (!terms) return null;
    const parts: string[] = [];
    if (terms.vendor_sku) parts.push(`Supplier SKU ${terms.vendor_sku}`);
    if (terms.price != null) parts.push(`Last price ${formatCurrency(terms.price)}`);
    if (terms.lead_time_days != null) parts.push(`Lead time ${terms.lead_time_days} day${terms.lead_time_days === 1 ? '' : 's'}`);
    return parts.length ? parts.join(' · ') : null;
}

/**
 * Supplier SKU and lead time to send with a PO / RFQ line (Pulse e42a8604).
 * Only keys that have a value are returned, so lines without supplier terms
 * post exactly what they did before.
 */
export function vendorFieldsForPayload(line: { _terms?: VendorTerms | null }): { supplier_sku?: string; lead_time_days?: number } {
    const t = line?._terms;
    if (!t) return {};
    return {
        ...(t.vendor_sku ? { supplier_sku: t.vendor_sku } : {}),
        ...(t.lead_time_days != null ? { lead_time_days: t.lead_time_days } : {}),
    };
}
