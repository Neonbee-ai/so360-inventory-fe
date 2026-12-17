/** Identity of a document line (PR / PO) for display; never blank. */
export interface LineItemRef {
    item_id?: string | null;
    description?: string | null;
    items?: { name?: string | null; sku?: string | null } | null;
}

export interface LineItemLabel {
    name: string;
    sku?: string;
    /** true when neither the catalog nor the line itself names the item */
    unresolved: boolean;
    /** short traceable id shown with the fallback */
    ref?: string;
}

export const UNRESOLVED_ITEM_LABEL = 'Item unavailable';

export function lineItemLabel(line: LineItemRef): LineItemLabel {
    const name = line.items?.name?.trim() || line.description?.trim();
    const sku = line.items?.sku?.trim() || undefined;
    if (name) return { name, sku, unresolved: false };
    return {
        name: UNRESOLVED_ITEM_LABEL,
        sku,
        unresolved: true,
        ref: line.item_id ? String(line.item_id).slice(0, 8) : undefined,
    };
}
