import { describe, it, expect } from 'vitest';
import {
    billLineRate,
    buildBreakup,
    computeLine,
    computeVendorInvoice,
    effectiveRate,
    lineTaxable,
    round2,
    roundOffError,
    type CalcLineInput,
} from './vendorInvoiceCalc';

/**
 * Pulse 4ab4225d. PARITY SPEC: the same file (apart from the test-runner import)
 * lives in so360-inventory-fe and so360-inventory-be. Both assert the same
 * fixtures and expected outputs against the identical vendorInvoiceCalc.ts.
 */
const MIX: CalcLineInput[] = [
    { quantity: 2, unit_price: 500, tax_mode: 'rate', tax_rate: 18 },
    { quantity: 1, unit_price: 200, tax_mode: 'rate', tax_rate: 5 },
];

describe('Given a vendor invoice with an 18% line and a 5% line', () => {
    it('When the supply is intra-state / Then CGST and SGST are equal halves per line and totals are the line sums', () => {
        const r = computeVendorInvoice(MIX, { supply_type: 'intra' });
        expect(r.taxable_amount).toBe(1200);
        expect(r.cgst_amount).toBe(95);
        expect(r.sgst_amount).toBe(95);
        expect(r.igst_amount).toBe(0);
        expect(r.total_tax).toBe(190);
        expect(r.total_amount).toBe(1390);
        expect(r.lines.map((l) => l.line_total)).toEqual([1180, 210]);
    });

    it('When the supply is intra-state / Then the breakup is grouped by component and half rate', () => {
        const r = computeVendorInvoice(MIX, { supply_type: 'intra' });
        expect(r.breakup).toEqual([
            { rate: 2.5, component: 'cgst', taxable: 200, amount: 5 },
            { rate: 9, component: 'cgst', taxable: 1000, amount: 90 },
            { rate: 2.5, component: 'sgst', taxable: 200, amount: 5 },
            { rate: 9, component: 'sgst', taxable: 1000, amount: 90 },
        ]);
    });

    it('When the supply is inter-state / Then IGST is charged at the full rate and CGST/SGST are zero', () => {
        const r = computeVendorInvoice(MIX, { supply_type: 'inter' });
        expect(r.igst_amount).toBe(190);
        expect(r.cgst_amount).toBe(0);
        expect(r.sgst_amount).toBe(0);
        expect(r.total_amount).toBe(1390);
        expect(r.breakup).toEqual([
            { rate: 5, component: 'igst', taxable: 200, amount: 10 },
            { rate: 18, component: 'igst', taxable: 1000, amount: 180 },
        ]);
    });

    it('When two lines share a rate / Then they collapse into one breakup row', () => {
        const rows = buildBreakup(
            [computeLine(MIX[0], 'intra'), computeLine({ quantity: 1, unit_price: 100, tax_mode: 'rate', tax_rate: 18 }, 'intra')],
            'intra',
        );
        expect(rows).toEqual([
            { rate: 9, component: 'cgst', taxable: 1100, amount: 99 },
            { rate: 9, component: 'sgst', taxable: 1100, amount: 99 },
        ]);
    });
});

describe('Given a per-line rate override', () => {
    const line: CalcLineInput = { quantity: 1, unit_price: 1000, tax_mode: 'rate', tax_rate: 18, rate_override: 12 };

    it('When an override is set / Then it wins over the tax code rate', () => {
        expect(effectiveRate(line)).toBe(12);
        const r = computeVendorInvoice([line], { supply_type: 'intra' });
        expect(r.cgst_amount).toBe(60);
        expect(r.total_amount).toBe(1120);
    });

    it('When the override is 0 / Then the line carries no GST', () => {
        expect(effectiveRate({ ...line, rate_override: 0 })).toBe(0);
    });

    it('When the override is empty / Then the tax code rate applies', () => {
        expect(effectiveRate({ ...line, rate_override: '' })).toBe(18);
        expect(effectiveRate({ ...line, rate_override: null })).toBe(18);
    });
});

describe('Given a line marked No GST', () => {
    it('When tax_mode is none even with a rate present / Then no tax is computed', () => {
        const r = computeVendorInvoice(
            [{ quantity: 3, unit_price: 33.33, tax_mode: 'none', tax_rate: 18 }],
            { supply_type: 'intra' },
        );
        expect(r.taxable_amount).toBe(99.99);
        expect(r.total_tax).toBe(0);
        expect(r.total_amount).toBe(99.99);
        expect(r.breakup).toEqual([]);
    });

    it('When there are no lines / Then every total is zero', () => {
        const r = computeVendorInvoice([], { supply_type: 'inter' });
        expect(r.total_amount).toBe(0);
        expect(r.lines).toEqual([]);
    });
});

describe('Given a round off', () => {
    it('When a negative round off is applied / Then payable is the pre-round total plus it', () => {
        const r = computeVendorInvoice(MIX, { supply_type: 'intra', round_off: -0.4 });
        expect(r.total_before_round_off).toBe(1390);
        expect(r.round_off).toBe(-0.4);
        expect(r.total_amount).toBe(1389.6);
    });

    it('When the round off is blank or zero / Then it is 0 and not negative zero', () => {
        expect(computeVendorInvoice(MIX, { supply_type: 'intra', round_off: '' }).round_off).toBe(0);
        expect(Object.is(computeVendorInvoice(MIX, { supply_type: 'intra', round_off: -0 }).round_off, 0)).toBe(true);
    });

    it('When the round off has 3 decimals / Then it is rejected', () => {
        expect(roundOffError(0.123, 100)).toBe('Round off must be a number with at most 2 decimals');
    });

    it('When the round off would make the payable negative / Then it is rejected', () => {
        expect(roundOffError(-1500, 1390)).toBe('Final payable amount cannot be negative');
    });

    it('When the round off is valid or absent / Then there is no error', () => {
        expect(roundOffError(-0.4, 1390)).toBeNull();
        expect(roundOffError(null, 1390)).toBeNull();
        expect(roundOffError(undefined, 1390)).toBeNull();
        expect(roundOffError('', 1390)).toBeNull();
    });
});

describe('Given the CGST/SGST rounding trap', () => {
    const trap: CalcLineInput = { quantity: 1, unit_price: 0.5, tax_mode: 'rate', tax_rate: 5 };

    it('When the halves are rounded separately / Then the tax is the sum of the halves, not one rounded 5%', () => {
        const l = computeLine(trap, 'intra');
        expect(l.cgst_amount).toBe(0.01);
        expect(l.sgst_amount).toBe(0.01);
        expect(l.tax_amount).toBe(0.02);
        expect(round2((0.5 * 5) / 100)).toBe(0.03);
    });

    it('When the bill line is sent with the derived rate / Then Accounting reproduces the stated tax exactly', () => {
        const fixtures: CalcLineInput[] = [trap, ...MIX, { quantity: 7, unit_price: 13.37, tax_mode: 'rate', tax_rate: 12 }];
        for (const f of fixtures) {
            const l = computeLine(f, 'intra');
            expect(round2((l.taxable_amount * billLineRate(l.taxable_amount, l.tax_amount)) / 100)).toBe(l.tax_amount);
        }
    });

    it('When there is no tax or no taxable value / Then the derived rate is 0', () => {
        expect(billLineRate(100, 0)).toBe(0);
        expect(billLineRate(0, 5)).toBe(0);
    });
});

describe('Given string and blank inputs', () => {
    it('When quantity and price arrive as strings / Then they are parsed', () => {
        expect(lineTaxable({ quantity: '2', unit_price: '10.50' })).toBe(21);
    });

    it('When quantity or price is blank or not a number / Then the line is worth zero', () => {
        expect(lineTaxable({ quantity: '', unit_price: 5 })).toBe(0);
        expect(lineTaxable({ quantity: 'abc', unit_price: 5 })).toBe(0);
        expect(lineTaxable({ quantity: undefined, unit_price: null })).toBe(0);
    });
});
