/**
 * Vendor invoice GST maths (Pulse 4ab4225d).
 *
 * IDENTICAL FILE in so360-inventory-fe (src/utils) and so360-inventory-be
 * (src/procurement). Keep both byte-for-byte equal; the parity spec in each
 * repo asserts the same outputs for the same fixtures. Pure: no imports, no IO.
 *
 * Rules
 *  - taxable = round2(quantity x unit_price) per line.
 *  - intra-state: CGST = SGST = round2(taxable x rate / 200) per line.
 *  - inter-state: IGST = round2(taxable x rate / 100) per line.
 *  - effective rate = rate_override when set, else the tax code rate; a line
 *    with tax_mode "none" carries no GST.
 *  - totals are the sum of the lines (never re-derived from a blended rate), so
 *    the CGST/SGST split can differ from a single 18% by a paisa and that is
 *    what the supplier charged. The bill line is then sent with the exact
 *    derived rate (billLineRate) so Accounting reproduces the stated tax.
 *  - round off is applied once, after GST; payable = total + round off.
 */

export type SupplyType = 'intra' | 'inter';
export type TaxMode = 'none' | 'rate';
export type GstComponent = 'cgst' | 'sgst' | 'igst';

export interface CalcLineInput {
    quantity: number | string | null | undefined;
    unit_price: number | string | null | undefined;
    tax_mode?: TaxMode | null;
    /** Rate (%) of the chosen tax code. */
    tax_rate?: number | string | null;
    /** Manual rate (%) that wins over the tax code rate. */
    rate_override?: number | string | null;
}

export interface CalcLine {
    taxable_amount: number;
    /** Effective GST rate in percent (0 when the line has no GST). */
    rate: number;
    cgst_amount: number;
    sgst_amount: number;
    igst_amount: number;
    tax_amount: number;
    /** taxable + tax. */
    line_total: number;
}

export interface BreakupRow {
    rate: number;
    component: GstComponent;
    taxable: number;
    amount: number;
}

export interface CalcResult {
    lines: CalcLine[];
    supply_type: SupplyType;
    taxable_amount: number;
    cgst_amount: number;
    sgst_amount: number;
    igst_amount: number;
    total_tax: number;
    total_before_round_off: number;
    round_off: number;
    /** Final payable = total_before_round_off + round_off. */
    total_amount: number;
    breakup: BreakupRow[];
}

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const toNum = (v: unknown): number => {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
};

const hasValue = (v: unknown): boolean => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** Effective GST rate (%) of one line. */
export function effectiveRate(line: Pick<CalcLineInput, 'tax_mode' | 'tax_rate' | 'rate_override'>): number {
    if (line.tax_mode === 'none') return 0;
    const r = hasValue(line.rate_override) ? toNum(line.rate_override) : toNum(line.tax_rate);
    return r > 0 ? r : 0;
}

export function lineTaxable(line: Pick<CalcLineInput, 'quantity' | 'unit_price'>): number {
    return round2(toNum(line.quantity) * toNum(line.unit_price));
}

export function computeLine(line: CalcLineInput, supply: SupplyType): CalcLine {
    const taxable = lineTaxable(line);
    const rate = effectiveRate(line);
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (rate > 0) {
        if (supply === 'inter') {
            igst = round2((taxable * rate) / 100);
        } else {
            cgst = round2((taxable * rate) / 200);
            sgst = cgst;
        }
    }
    const tax = round2(cgst + sgst + igst);
    return {
        taxable_amount: taxable,
        rate,
        cgst_amount: cgst,
        sgst_amount: sgst,
        igst_amount: igst,
        tax_amount: tax,
        line_total: round2(taxable + tax),
    };
}

const ORDER: Record<GstComponent, number> = { cgst: 0, sgst: 1, igst: 2 };

/** GST breakup grouped by component and rate (CGST/SGST rows carry half the rate). */
export function buildBreakup(lines: CalcLine[], supply: SupplyType): BreakupRow[] {
    const acc = new Map<string, BreakupRow>();
    const add = (component: GstComponent, rate: number, taxable: number, amount: number) => {
        const key = `${component}|${rate}`;
        const row = acc.get(key) ?? { rate, component, taxable: 0, amount: 0 };
        row.taxable = round2(row.taxable + taxable);
        row.amount = round2(row.amount + amount);
        acc.set(key, row);
    };
    for (const l of lines) {
        if (!(l.rate > 0)) continue;
        if (supply === 'inter') {
            add('igst', l.rate, l.taxable_amount, l.igst_amount);
        } else {
            const half = l.rate / 2;
            add('cgst', half, l.taxable_amount, l.cgst_amount);
            add('sgst', half, l.taxable_amount, l.sgst_amount);
        }
    }
    return [...acc.values()].sort((a, b) => ORDER[a.component] - ORDER[b.component] || a.rate - b.rate);
}

/**
 * Validate the signed round off against the pre-round total (same rule as the
 * Accounting bill): at most 2 decimals, any sign and size, final payable never
 * below zero. Returns an error message or null.
 */
export function roundOffError(value: number | string | null | undefined, preRoundTotal: number): string | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
        return 'Round off must be a number with at most 2 decimals';
    }
    if (round2(preRoundTotal + round2(n)) < 0) return 'Final payable amount cannot be negative';
    return null;
}

export function computeVendorInvoice(
    inputs: CalcLineInput[],
    opts: { supply_type: SupplyType; round_off?: number | string | null },
): CalcResult {
    const supply: SupplyType = opts.supply_type === 'inter' ? 'inter' : 'intra';
    const lines = inputs.map((l) => computeLine(l, supply));
    const sum = (pick: (l: CalcLine) => number) => round2(lines.reduce((s, l) => s + pick(l), 0));
    const taxable = sum((l) => l.taxable_amount);
    const cgst = sum((l) => l.cgst_amount);
    const sgst = sum((l) => l.sgst_amount);
    const igst = sum((l) => l.igst_amount);
    const tax = round2(cgst + sgst + igst);
    const before = round2(taxable + tax);
    const ro = round2(toNum(opts.round_off));
    return {
        lines,
        supply_type: supply,
        taxable_amount: taxable,
        cgst_amount: cgst,
        sgst_amount: sgst,
        igst_amount: igst,
        total_tax: tax,
        total_before_round_off: before,
        round_off: ro === 0 ? 0 : ro,
        total_amount: round2(before + ro),
        breakup: buildBreakup(lines, supply),
    };
}

/**
 * The exact combined rate (%) to put on the Accounting bill line so its own
 * tax calculation reproduces the stated tax to the paisa (the CGST/SGST split
 * trap: two halves rounded separately are not always round2(rate% of taxable)).
 */
export function billLineRate(taxable: number, tax: number): number {
    return taxable > 0 && tax > 0 ? (tax / taxable) * 100 : 0;
}
