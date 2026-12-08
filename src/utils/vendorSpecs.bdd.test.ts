import { describe, it, expect } from 'vitest';
import {
    buildSpecSections, dimensionSummary, isVendorProductsEnabled, toSpecsPayload, validateSpecValues, VENDOR_PRODUCTS_FLAG,
} from './vendorSpecs';

const attr = (field_name: string, label: string, sort_order: number, group_id: string | null, extra: any = {}) => ({
    id: field_name, product_type_id: 't1', field_name, label, field_type: 'number' as const, is_required: false, sort_order, group_id, unit: 'mm', ...extra,
});
const grp = (id: string, label: string, sort_order: number, placements: any = { pdp_specs: true }) => ({
    id, product_type_id: 't1', group_key: id, label, sort_order, placements,
});

// Configured order is Breadth, Height, Length (as in the Cacoon screenshot); Width is configured last.
const furniture = [
    attr('breadth', 'Breadth', 1, 'dims'), attr('height', 'Height', 2, 'dims'), attr('length', 'Length', 3, 'dims'),
    attr('width', 'Width', 4, 'dims'), attr('rack_no', 'Rack Number', 1, 'internal', { field_type: 'text', unit: undefined }),
    attr('material', 'Material', 1, 'finish', { field_type: 'text', unit: undefined }),
];
const groups = [grp('dims', 'Dimensions', 1), grp('finish', 'Material & Finish', 2), grp('internal', 'Internal', 3, { vendor_specs: false })];

describe('buildSpecSections', () => {
    it('Given furniture attributes configured B,H,L,W / When built / Then dimensions read Length, Breadth, Width, then Height', () => {
        const dims = buildSpecSections(furniture as any, groups as any)[0];
        expect(dims.attributes.map(a => a.field_name)).toEqual(['length', 'breadth', 'width', 'height']);
    });
    it('Given a group with vendor_specs=false / When built / Then it is hidden, others stay', () => {
        const keys = buildSpecSections(furniture as any, groups as any).flatMap(s => s.attributes.map(a => a.field_name));
        expect(keys).not.toContain('rack_no');
        expect(keys).toContain('material');
    });
    it('Given a group without a vendor_specs key / When built / Then it is shown by default', () => {
        expect(buildSpecSections(furniture as any, [grp('dims', 'Dimensions', 1, {}), grp('finish', 'F', 2, {}), grp('internal', 'I', 3, {})] as any).map(s => s.key)).toContain('internal');
    });
    it('Given a non-furniture type / When built / Then only its own attributes appear, in configured order', () => {
        const fabric = [attr('weave', 'Weave', 2, 'g', { field_type: 'text' }), attr('gsm', 'GSM', 1, 'g')];
        const out = buildSpecSections(fabric as any, [grp('g', 'Fabric', 1)] as any);
        expect(out.flatMap(s => s.attributes.map(a => a.field_name))).toEqual(['gsm', 'weave']);
    });
    it('Given ungrouped attributes / When built / Then they follow the groups and inputs are not mutated', () => {
        const input = [attr('ply', 'Ply', 1, null)];
        const copy = JSON.stringify(input);
        expect(buildSpecSections(input as any, []).map(s => s.key)).toEqual(['other']);
        expect(JSON.stringify(input)).toBe(copy);
    });
});

describe('dimensionSummary / payload / validation', () => {
    const sections = buildSpecSections(furniture as any, groups as any);
    it('Given supplier values / When summarised / Then L x B x W with the unit, Height excluded, zero kept', () => {
        expect(dimensionSummary(sections, { length: 120, breadth: 0, width: 75, height: 90 })).toBe('120 × 0 × 75 mm');
    });
    it('Given no dimension values / When summarised / Then null', () => {
        expect(dimensionSummary(sections, { material: 'Oak' })).toBeNull();
    });
    it('Given form strings / When converted / Then numbers are numeric, blanks dropped, zero kept', () => {
        expect(toSpecsPayload(sections, { length: '0', breadth: '', material: 'Oak' })).toEqual({ length: 0, material: 'Oak' });
    });
    it('Given required and non-numeric values / When validated / Then messages are returned', () => {
        const req = buildSpecSections([attr('length', 'Length', 1, null, { is_required: true })] as any, []);
        expect(validateSpecValues(req, {}).length).toMatch(/required/);
        expect(validateSpecValues(req, { length: 'x' }).length).toMatch(/number/);
        expect(validateSpecValues(req, { length: '0' })).toEqual({});
    });
});

describe('isVendorProductsEnabled', () => {
    it('Given the flag on / Then true and the key is submodule:inventory:vendor_products', () => {
        const calls: string[] = [];
        expect(isVendorProductsEnabled({ isFeatureEnabled: (k: string) => (calls.push(k), true) })).toBe(true);
        expect(calls).toEqual([VENDOR_PRODUCTS_FLAG]);
        expect(VENDOR_PRODUCTS_FLAG).toBe('submodule:inventory:vendor_products');
    });
    it('Given the flag off, missing bridge or a throwing bridge / Then false', () => {
        expect(isVendorProductsEnabled({ isFeatureEnabled: () => false })).toBe(false);
        expect(isVendorProductsEnabled(undefined)).toBe(false);
        expect(isVendorProductsEnabled({ isFeatureEnabled: () => { throw new Error('x'); } })).toBe(false);
    });
});
