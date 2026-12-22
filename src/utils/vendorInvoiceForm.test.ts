import { describe, it, expect } from 'vitest';
import {
    accountSelectOptions, applyItemToLine, applyRateOverride, applyTaxChoice, buildPayload, computeDraft, draftsFromServer,
    hasErrors, isInvoiceEditable, isVendorInvoiceLinesEnabled, newLine, supplyLabel, toLinePayload, validateForm,
    type TaxCodeOption,
} from './vendorInvoiceForm';

/** Pulse 4ab4225d: the logic behind the multi-line vendor invoice page. */
const CODES: TaxCodeOption[] = [
    { id: 'tc18', name: 'GST 18%', rate: 18 },
    { id: 'tc5', name: 'GST 5%', rate: 5 },
];
const header = { invoiceNumber: 'INV-1', invoiceDate: '2026-12-22', dueDate: '', poId: '' };
const line = (p = {}) => newLine({ description: 'Steel', quantity: '2', unit_price: '500', tax_mode: 'rate', tax_code_id: 'tc18', tax_rate: 18, ...p });

describe('Given a draft with an 18% and a 5% line', () => {
    const lines = [line(), line({ description: 'Freight', quantity: '1', unit_price: '200', tax_code_id: 'tc5', tax_rate: 5 })];

    it('When computed intra-state / Then totals match the server calc', () => {
        const c = computeDraft(lines, 'intra', null);
        expect([c.taxable_amount, c.cgst_amount, c.sgst_amount, c.total_amount]).toEqual([1200, 95, 95, 1390]);
    });

    it('When computed inter-state / Then IGST carries the tax', () => {
        const c = computeDraft(lines, 'inter', null);
        expect([c.igst_amount, c.cgst_amount, c.total_amount]).toEqual([190, 0, 1390]);
    });

    it('When a blank price is typed / Then the line counts as zero, not NaN', () => {
        expect(computeDraft([line({ unit_price: '' })], 'intra', null).total_amount).toBe(0);
    });

    it('When a round off is given / Then payable includes it', () => {
        expect(computeDraft(lines, 'intra', -0.4).total_amount).toBe(1389.6);
    });
});

describe('Given picking a product', () => {
    const item = { id: 'i1', name: 'Bolt M8', cost: 12.5, hsn_code: '7318', tax_code_id: 'tc18' };

    it('When the product has a cost and a known tax code / Then name, price, HSN and rate are filled', () => {
        const l = applyItemToLine(newLine(), item, CODES);
        expect(l).toMatchObject({ line_kind: 'product', item_id: 'i1', description: 'Bolt M8', unit_price: '12.5', hsn_code: '7318', tax_mode: 'rate', tax_code_id: 'tc18', tax_rate: 18 });
    });

    it('When the product has no cost / Then the typed price is kept', () => {
        expect(applyItemToLine(newLine({ unit_price: '99' }), { ...item, cost: 0 }, CODES).unit_price).toBe('99');
    });

    it('When the product has no tax code or an unknown one / Then the line is No GST', () => {
        expect(applyItemToLine(newLine(), { ...item, tax_code_id: null }, CODES)).toMatchObject({ tax_mode: 'none', tax_code_id: null });
        expect(applyItemToLine(newLine(), { ...item, tax_code_id: 'gone' }, CODES)).toMatchObject({ tax_mode: 'none', tax_rate: null });
    });

    it('When the product carries cost_price instead of cost / Then it is used', () => {
        expect(applyItemToLine(newLine(), { id: 'i2', name: 'N', cost_price: 7 }, CODES).unit_price).toBe('7');
    });
});

describe('Given the GST choice on a line', () => {
    it('When a tax code is chosen / Then its rate applies and a manual override is cleared', () => {
        const l = applyTaxChoice(line({ rate_override: '12' }), 'tc5', CODES);
        expect(l).toMatchObject({ tax_mode: 'rate', tax_code_id: 'tc5', tax_rate: 5, rate_override: '' });
    });

    it('When No GST is chosen / Then the line has no rate', () => {
        expect(applyTaxChoice(line(), '', CODES)).toMatchObject({ tax_mode: 'none', tax_code_id: null, tax_rate: null });
    });

    it('When an unknown tax code id arrives / Then it falls back to No GST', () => {
        expect(applyTaxChoice(line(), 'zzz', CODES).tax_mode).toBe('none');
    });

    it('When a manual % is typed / Then the line is in rate mode and the override wins in the calc', () => {
        const l = applyRateOverride(line({ tax_mode: 'none', tax_code_id: null, tax_rate: null }), '12');
        expect(l).toMatchObject({ tax_mode: 'rate', rate_override: '12' });
        expect(computeDraft([{ ...l, quantity: '1', unit_price: '1000' }], 'intra', null).cgst_amount).toBe(60);
    });

    it('When the manual % is cleared / Then the tax code rate applies again', () => {
        expect(applyRateOverride(line({ rate_override: '12' }), '').rate_override).toBe('');
    });
});

describe('validateForm', () => {
    const ok = [line()];
    const calc = computeDraft(ok, 'intra', null);

    it('Given a complete form / Then there are no errors', () => {
        expect(hasErrors(validateForm(header, ok, calc, null, { requireNumber: true }))).toBe(false);
    });

    it('Given no invoice number on a new invoice / Then it is required, but not when editing', () => {
        expect(validateForm({ ...header, invoiceNumber: ' ' }, ok, calc, null, { requireNumber: true }).form).toBe('Invoice number is required');
        expect(validateForm({ ...header, invoiceNumber: '' }, ok, calc, null, { requireNumber: false }).form).toBeUndefined();
    });

    it('Given a due date before the invoice date / Then it is rejected', () => {
        expect(validateForm({ ...header, dueDate: '2026-12-01' }, ok, calc, null, { requireNumber: true }).form).toMatch(/Due date cannot be earlier/);
    });

    it('Given no invoice date / Then it is required', () => {
        expect(validateForm({ ...header, invoiceDate: '' }, ok, calc, null, { requireNumber: true }).form).toBe('Invoice date is required');
    });

    it('Given no lines / Then at least one is required', () => {
        expect(validateForm(header, [], computeDraft([], 'intra', null), null, { requireNumber: true }).form).toBe('Add at least one line');
    });

    it.each([
        [{ description: ' ' }, 'Line 1: describe what was bought'],
        [{ quantity: '0' }, 'Line 1: quantity must be greater than zero'],
        [{ unit_price: '' }, 'Line 1: enter a price above zero'],
        [{ rate_override: '120' }, 'Line 1: GST % must be between 0 and 100'],
    ])('Given a bad line %j / Then the line error is "%s"', (patch, message) => {
        const l = line(patch);
        const e = validateForm(header, [l], computeDraft([l], 'intra', null), null, { requireNumber: true });
        expect(e.lines[l.key]).toBe(message);
        expect(hasErrors(e)).toBe(true);
    });

    it('Given a round off that makes the payable negative / Then it is rejected', () => {
        expect(validateForm(header, ok, calc, -5000, { requireNumber: true }).form).toBe('Final payable amount cannot be negative');
    });
});

describe('buildPayload / toLinePayload', () => {
    const lines = [line({ item_id: 'i1', hsn_code: ' 7318 ', account_id: 'acc1' }), line({ description: ' Freight ', tax_mode: 'none', tax_code_id: null, tax_rate: null, rate_override: '12' })];
    const calc = computeDraft(lines, 'inter', -0.4);

    it('Given product and custom lines / When built / Then each carries only what is set, trimmed', () => {
        const p = buildPayload(header, lines, 'inter', calc, 'https://x/y.pdf');
        expect(p).toMatchObject({ invoice_date: '2026-12-22', supply_type: 'inter', attachment_url: 'https://x/y.pdf', round_off: -0.4, total_amount: calc.total_amount });
        expect(p).not.toHaveProperty('due_date');
        expect(p).not.toHaveProperty('po_id');
        expect(p.lines[0]).toEqual({ line_kind: 'product', item_id: 'i1', description: 'Steel', hsn_code: '7318', quantity: 2, unit_price: 500, tax_mode: 'rate', tax_code_id: 'tc18', tax_rate: 18, account_id: 'acc1' });
        expect(p.lines[1]).toEqual({ line_kind: 'custom', description: 'Freight', quantity: 2, unit_price: 500, tax_mode: 'none', rate_override: 12 });
    });

    it('Given a due date, PO and no round off / When built / Then they are included and round_off is omitted', () => {
        const c = computeDraft([line()], 'intra', null);
        const p = buildPayload({ ...header, dueDate: '2026-12-31', poId: 'po1' }, [line()], 'intra', c);
        expect(p).toMatchObject({ due_date: '2026-12-31', po_id: 'po1' });
        expect(p).not.toHaveProperty('round_off');
        expect(p).not.toHaveProperty('attachment_url');
    });

    it('Given a line / When mapped / Then the kind follows the item id', () => {
        expect(toLinePayload(line({ line_kind: 'product' })).line_kind).toBe('custom');
    });
});

describe('draftsFromServer', () => {
    it('Given stored lines with a tax code and an override / When loaded / Then they are editable drafts', () => {
        const [d] = draftsFromServer([{ item_id: 'i1', description: 'Bolt', quantity: 3, unit_price: 10, gst_rate: 12, tax_code_id: 'tc18', account_id: 'a1', metadata: { hsn_code: '7318', tax_rate: 18, rate_override: 12 } }], CODES);
        expect(d).toMatchObject({ line_kind: 'product', quantity: '3', unit_price: '10', tax_mode: 'rate', tax_code_id: 'tc18', tax_rate: 18, rate_override: '12', hsn_code: '7318', account_id: 'a1' });
    });

    it('Given the implicit legacy line with a rate but no tax code / When loaded / Then the rate becomes a manual %', () => {
        const [d] = draftsFromServer([{ synthesized: true, description: 'Vendor invoice INV-1', quantity: 1, unit_price: 1000, gst_rate: 18, tax_code_id: null, metadata: {} }], CODES);
        expect(d).toMatchObject({ tax_mode: 'rate', rate_override: '18', tax_code_id: null });
        expect(computeDraft([d], 'intra', null).total_amount).toBe(1180);
    });

    it('Given a no-GST line / When loaded / Then it is No GST', () => {
        const [d] = draftsFromServer([{ description: 'x', quantity: 1, unit_price: 5, gst_rate: 0, metadata: {} }], CODES);
        expect(d).toMatchObject({ tax_mode: 'none', tax_rate: null, rate_override: '' });
    });

    it('Given nothing / Then there are no drafts', () => {
        expect(draftsFromServer(undefined as any, CODES)).toEqual([]);
    });
});

describe('isInvoiceEditable', () => {
    it.each([
        [{ lines_editable: false }, false],
        [{ metadata: { accounting: { bill_status: 'approved' } } }, false],
        [{ metadata: { accounting: { bill_status: 'paid' } } }, false],
        [{ metadata: { accounting: { bill_status: 'draft' } } }, true],
        [{ metadata: { accounting: { bill_status: 'pending' } } }, true],
        [{ metadata: {} }, true],
        [null, true],
    ])('Given %j / Then editable is %s', (detail, expected) => {
        expect(isInvoiceEditable(detail as any)).toBe(expected);
    });
});

describe('accountSelectOptions', () => {
    it('Given grouped accounts / Then flat options carry their group and a code-prefixed label', () => {
        const opts = accountSelectOptions([
            { label: 'Expense - Cogs', options: [{ id: 'a', code: '5100', name: 'COGS' }] },
            { label: 'Asset', options: [{ id: 'b', code: null, name: 'Vehicles' }] },
        ]);
        expect(opts).toEqual([
            { value: 'a', label: '5100 COGS', group: 'Expense - Cogs' },
            { value: 'b', label: 'Vehicles', group: 'Asset' },
        ]);
        expect(accountSelectOptions(undefined)).toEqual([]);
    });
});

describe('flag helper and labels', () => {
    it('Given the shell reports the flag / Then it is on only when exactly true', () => {
        expect(isVendorInvoiceLinesEnabled({ isFeatureEnabled: (k: string) => k === 'submodule:inventory:vendor_invoice_lines' })).toBe(true);
        expect(isVendorInvoiceLinesEnabled({ isFeatureEnabled: () => false })).toBe(false);
        expect(isVendorInvoiceLinesEnabled(null)).toBe(false);
        expect(isVendorInvoiceLinesEnabled({ isFeatureEnabled: () => { throw new Error('x'); } })).toBe(false);
    });

    it('Given a supply type / Then its label says which GST applies', () => {
        expect(supplyLabel('intra')).toBe('CGST + SGST (same state)');
        expect(supplyLabel('inter')).toBe('IGST (other state)');
    });
});
