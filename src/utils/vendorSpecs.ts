import { dimensionRole, orderAttributesForDisplay } from './dimensionOrder';
import type { AttributeGroup, ProductTypeAttribute } from '../types/productTypes';

/** Flag for the vendor "Products supplied" section (Pulse 66ad4e77). */
export const VENDOR_PRODUCTS_FLAG = 'submodule:inventory:vendor_products';

export function isVendorProductsEnabled(shell: any): boolean {
    try {
        return shell?.isFeatureEnabled?.(VENDOR_PRODUCTS_FLAG) === true;
    } catch {
        return false;
    }
}

export interface SpecSection {
    key: string;
    label: string;
    attributes: ProductTypeAttribute[];
}

/** A group is shown to suppliers unless placements.vendor_specs is explicitly false. */
export const isVendorVisibleGroup = (group?: Pick<AttributeGroup, 'placements'> | null) =>
    group?.placements?.vendor_specs !== false;

/**
 * Supplier-spec fields for one item's product type, from the same definitions the Item form uses:
 * groups by sort_order (hidden ones dropped), attributes by sort_order, then dimensions forced to
 * Length, Breadth, Width, Height. Ungrouped attributes follow the groups. Never mutates inputs.
 */
export function buildSpecSections(attributes: ProductTypeAttribute[], groups: AttributeGroup[]): SpecSection[] {
    const ordered = [...groups].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.label.localeCompare(b.label));
    const hidden = new Set(groups.filter(g => !isVendorVisibleGroup(g)).map(g => g.id));
    const known = new Set(groups.map(g => g.id));
    const sections: SpecSection[] = [];
    for (const g of ordered) {
        if (hidden.has(g.id)) continue;
        const attrs = orderAttributesForDisplay(attributes.filter(a => a.group_id === g.id));
        if (attrs.length) sections.push({ key: g.id, label: g.label, attributes: attrs });
    }
    const loose = orderAttributesForDisplay(attributes.filter(a => !a.group_id || !known.has(a.group_id)));
    if (loose.length) sections.push({ key: 'other', label: 'Other specifications', attributes: loose });
    return sections;
}

/** "120 x 60 x 75 mm" in L, B, W order from the supplier's values; null when no dimension is filled. */
export function dimensionSummary(
    sections: SpecSection[],
    specs: Record<string, unknown> | null | undefined,
): string | null {
    const dims = sections
        .flatMap(s => s.attributes)
        .filter(a => ['length', 'breadth', 'width'].includes(dimensionRole(a.field_name, a.label) ?? ''))
        .filter(a => specs?.[a.field_name] !== undefined && specs?.[a.field_name] !== null && specs?.[a.field_name] !== '');
    if (!dims.length) return null;
    const unit = dims.find(a => a.unit)?.unit;
    return `${dims.map(a => String(specs![a.field_name])).join(' × ')}${unit ? ` ${unit}` : ''}`;
}

/** Drop blanks, keep zero; numbers are sent as numbers. */
export function toSpecsPayload(sections: SpecSection[], values: Record<string, string>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const a of sections.flatMap(s => s.attributes)) {
        const raw = values[a.field_name];
        if (raw === undefined || raw === '') continue;
        out[a.field_name] = a.field_type === 'number' ? Number(raw) : a.field_type === 'boolean' ? raw === 'true' : raw;
    }
    return out;
}

/** Client-side required/numeric check, same rules the API enforces. Returns field_name -> message. */
export function validateSpecValues(sections: SpecSection[], values: Record<string, string>): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const a of sections.flatMap(s => s.attributes)) {
        const raw = values[a.field_name];
        const blank = raw === undefined || raw === '';
        if (blank && a.is_required) errors[a.field_name] = `${a.label} is required`;
        else if (!blank && a.field_type === 'number' && !Number.isFinite(Number(raw))) errors[a.field_name] = `${a.label} must be a number`;
    }
    return errors;
}
