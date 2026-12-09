import { describe, it, expect } from 'vitest';
import { termsForVendor, applyVendorTerms, describeTerms, supplierSkuNote, vendorFieldsForPayload } from './vendorTerms';

const rows = [
    { vendor_id: 'v1', vendor_sku: ' SK-1 ', last_price: '12.50', lead_time_days: 7, is_preferred: true },
    { vendor_id: 'v2', vendor_sku: '', last_price: null, lead_time_days: null },
    { vendor_id: 'v3', vendor_sku: null, last_price: 0, lead_time_days: 0 },
];
const PO = { priceField: 'unit_price', descField: 'description' };

describe('termsForVendor', () => {
    it('given a vendor link with sku, price and lead time, when read, then all three are returned normalised', () => {
        expect(termsForVendor(rows, 'v1')).toEqual({ vendor_sku: 'SK-1', price: 12.5, lead_time_days: 7 });
    });
    it('given a link with no usable values, when read, then null', () => {
        expect(termsForVendor(rows, 'v2')).toBeNull();
    });
    it('given a zero price and zero lead time, then price is dropped but a zero lead time is kept', () => {
        expect(termsForVendor(rows, 'v3')).toEqual({ vendor_sku: null, price: null, lead_time_days: 0 });
    });
    it('given a vendor that does not supply the item, when read, then null', () => {
        expect(termsForVendor(rows, 'v9')).toBeNull();
    });
    it('given a non-array response or no vendor, then null', () => {
        expect(termsForVendor({ data: [] }, 'v1')).toBeNull();
        expect(termsForVendor(rows, '')).toBeNull();
    });
});

describe('applyVendorTerms', () => {
    const terms = { vendor_sku: 'SK-1', price: 12.5, lead_time_days: 7 };
    it('given an untouched catalog line, when terms apply, then price and supplier sku note are prefilled and the key recorded', () => {
        const out = applyVendorTerms({ unit_price: 9, description: '' }, terms, 'v1:i1', PO);
        expect(out.unit_price).toBe(12.5);
        expect(out.description).toBe(supplierSkuNote('SK-1'));
        expect(out._termsKey).toBe('v1:i1');
        expect(out._terms).toEqual(terms);
    });
    it('given a price the user typed, when terms apply, then the price is kept', () => {
        const out = applyVendorTerms({ unit_price: 11, description: '', _priceTouched: true }, terms, 'k', PO);
        expect(out.unit_price).toBe(11);
    });
    it('given a hand-written description, when terms apply, then it is not overwritten', () => {
        const out = applyVendorTerms({ unit_price: 9, description: 'Matte finish' }, terms, 'k', PO);
        expect(out.description).toBe('Matte finish');
    });
    it('given a line copied from a requisition with an estimate, when terms apply, then the estimate is kept', () => {
        const out = applyVendorTerms({ unit_price: 20, pr_line_id: 'pl1', description: '' }, terms, 'k', PO);
        expect(out.unit_price).toBe(20);
    });
    it('given a requisition line without an estimate, when terms apply, then the supplier price fills it', () => {
        const out = applyVendorTerms({ unit_price: 0, pr_line_id: 'pl1', description: '' }, terms, 'k', PO);
        expect(out.unit_price).toBe(12.5);
    });
    it('given prefilled values and the vendor changes to one without terms, when applied, then price reverts to the catalog price and the note is removed', () => {
        const first = applyVendorTerms({ unit_price: 9, description: '' }, terms, 'v1:i1', PO);
        const back = applyVendorTerms(first, null, 'v2:i1', PO);
        expect(back.unit_price).toBe(9);
        expect(back.description).toBe('');
        expect(back._terms).toBeNull();
    });
    it('given prefilled values and the vendor changes to one with other terms, then they are replaced, not stacked', () => {
        const first = applyVendorTerms({ unit_price: 9, description: '' }, terms, 'v1:i1', PO);
        const second = applyVendorTerms(first, { vendor_sku: 'ZZ', price: 8, lead_time_days: null }, 'v2:i1', PO);
        expect(second.unit_price).toBe(8);
        expect(second.description).toBe('Supplier SKU: ZZ');
    });
    it('given a form without a description field (RFQ), when terms apply, then only the target price is prefilled', () => {
        const out = applyVendorTerms({ target_unit_price: '' }, terms, 'k', { priceField: 'target_unit_price' });
        expect(out.target_unit_price).toBe(12.5);
        expect(out).not.toHaveProperty('description');
    });
});

describe('describeTerms', () => {
    const money = (n: number) => `$${n}`;
    it('given full terms, then sku, price and lead time are summarised', () => {
        expect(describeTerms({ vendor_sku: 'SK-1', price: 12.5, lead_time_days: 1 }, money)).toBe('Supplier SKU SK-1 · Last price $12.5 · Lead time 1 day');
    });
    it('given no terms, then null', () => {
        expect(describeTerms(null, money)).toBeNull();
    });
});

describe('vendorFieldsForPayload', () => {
    it('given terms with sku and lead time, when building the payload, then both are sent', () => {
        expect(vendorFieldsForPayload({ _terms: { vendor_sku: 'SK-1', price: 5, lead_time_days: 7 } })).toEqual({ supplier_sku: 'SK-1', lead_time_days: 7 });
    });
    it('given zero lead time, then it is still sent', () => {
        expect(vendorFieldsForPayload({ _terms: { vendor_sku: null, price: null, lead_time_days: 0 } })).toEqual({ lead_time_days: 0 });
    });
    it('given only a sku, then lead time is omitted', () => {
        expect(vendorFieldsForPayload({ _terms: { vendor_sku: 'SK-2', price: null, lead_time_days: null } })).toEqual({ supplier_sku: 'SK-2' });
    });
    it('given no terms, then nothing extra is sent', () => {
        expect(vendorFieldsForPayload({ _terms: null })).toEqual({});
        expect(vendorFieldsForPayload({})).toEqual({});
    });
});
