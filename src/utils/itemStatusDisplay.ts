/**
 * Single source of truth for the item status shown in the page header.
 * `product_status` (the lifecycle state, only changed through the gated
 * lifecycle endpoints) decides; `is_active` is an operational flag that must
 * never make a draft/archived product look Active (Pulse c1534850).
 */
export type ItemStatusTone = 'success' | 'neutral' | 'warning';

export interface ItemStatusDisplay {
    label: 'Active' | 'Inactive' | 'Draft' | 'Archived';
    tone: ItemStatusTone;
    isActive: boolean;
}

export function getItemStatusDisplay(item: { product_status?: string | null; is_active?: boolean | null }): ItemStatusDisplay {
    const lifecycle = item.product_status || 'draft';
    if (lifecycle === 'archived') return { label: 'Archived', tone: 'neutral', isActive: false };
    if (lifecycle !== 'active') return { label: 'Draft', tone: 'warning', isActive: false };
    return item.is_active === false
        ? { label: 'Inactive', tone: 'neutral', isActive: false }
        : { label: 'Active', tone: 'success', isActive: true };
}
