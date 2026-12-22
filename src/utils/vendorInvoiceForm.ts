/**
 * Form logic of the multi-line New/Edit vendor invoice page (Pulse 4ab4225d).
 * Pure: the page renders, this decides. All GST maths comes from
 * vendorInvoiceCalc (identical to the inventory-be copy), so the totals the
 * user sees are the totals the server stores.
 */
import {
    computeVendorInvoice,
    roundOffError,
    type CalcLineInput,
    type CalcResult,
    type SupplyType,
} from './vendorInvoiceCalc';

/** Rollout flag: on = this page replaces the Create Vendor Invoice modal. */
export const VENDOR_INVOICE_LINES_FLAG = 'submodule:inventory:vendor_invoice_lines';

export function isVendorInvoiceLinesEnabled(shell: any): boolean {
    try {
        return shell?.isFeatureEnabled?.(VENDOR_INVOICE_LINES_FLAG) === true;
    } catch {
        return false;
    }
}

export interface TaxCodeOption {
    id: string;
    name: string;
    code?: string;
    rate: number;
}

export interface LineDraft {
    key: string;
    line_kind: 'product' | 'custom';
    item_id: string | null;
    description: string;
    hsn_code: string;
    quantity: string;
    unit_price: string;
    tax_mode: 'none' | 'rate';
    tax_code_id: string | null;
    /** Rate (%) of the chosen tax code. */
    tax_rate: number | null;
    /** Manual % that wins over the tax code rate; '' = none. */
    rate_override: string;
    account_id: string | null;
}

let seq = 0;
export const newLine = (patch: Partial<LineDraft> = {}): LineDraft => ({
    key: `l${++seq}`,
    line_kind: 'custom',
    item_id: null,
    description: '',
    hsn_code: '',
    quantity: '1',
    unit_price: '',
    tax_mode: 'none',
    tax_code_id: null,
    tax_rate: null,
    rate_override: '',
    account_id: null,
    ...patch,
});

const num = (v: string | number | null | undefined): number => {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return Number.isFinite(n) ? n : 0;
};

export function toCalcInputs(lines: LineDraft[]): CalcLineInput[] {
    return lines.map((l) => ({
        quantity: num(l.quantity),
        unit_price: num(l.unit_price),
        tax_mode: l.tax_mode,
        tax_rate: l.tax_rate,
        rate_override: l.rate_override === '' ? null : num(l.rate_override),
    }));
}

export function computeDraft(lines: LineDraft[], supply: SupplyType, roundOff: number | null): CalcResult {
    return computeVendorInvoice(toCalcInputs(lines), { supply_type: supply, round_off: roundOff });
}

/** Picking a product fills description, price (its cost), HSN and tax code; the user can still edit all of it. */
export function applyItemToLine(
    line: LineDraft,
    item: { id: string; name: string; cost?: number | null; cost_price?: number | null; hsn_code?: string | null; tax_code_id?: string | null },
    taxCodes: TaxCodeOption[],
): LineDraft {
    const cost = Number(item.cost ?? item.cost_price ?? 0);
    const code = item.tax_code_id ? taxCodes.find((t) => t.id === item.tax_code_id) : undefined;
    return {
        ...line,
        line_kind: 'product',
        item_id: item.id,
        description: item.name,
        hsn_code: item.hsn_code ?? '',
        unit_price: cost > 0 ? String(cost) : line.unit_price,
        ...(code
            ? { tax_mode: 'rate' as const, tax_code_id: code.id, tax_rate: code.rate, rate_override: '' }
            : { tax_mode: 'none' as const, tax_code_id: null, tax_rate: null, rate_override: '' }),
    };
}

/** '' = No GST; otherwise a tax code id. Changing the code clears a manual override. */
export function applyTaxChoice(line: LineDraft, taxCodeId: string, taxCodes: TaxCodeOption[]): LineDraft {
    const code = taxCodeId ? taxCodes.find((t) => t.id === taxCodeId) : undefined;
    if (!code) return { ...line, tax_mode: 'none', tax_code_id: null, tax_rate: null, rate_override: '' };
    return { ...line, tax_mode: 'rate', tax_code_id: code.id, tax_rate: code.rate, rate_override: '' };
}

/** A manual % turns the line to "rate" mode even with no tax code (a code-less custom rate). */
export function applyRateOverride(line: LineDraft, value: string): LineDraft {
    if (value === '') return { ...line, rate_override: '' };
    return { ...line, rate_override: value, tax_mode: 'rate' };
}

export interface FormHeader {
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    poId: string;
}

export interface FormErrors {
    form?: string;
    lines: Record<string, string>;
}

/** Client-side checks that mirror the server (which stays the authority). */
export function validateForm(
    header: FormHeader,
    lines: LineDraft[],
    calc: CalcResult,
    roundOff: number | null,
    opts: { requireNumber: boolean },
): FormErrors {
    const errors: FormErrors = { lines: {} };
    if (opts.requireNumber && !header.invoiceNumber.trim()) errors.form = 'Invoice number is required';
    else if (!header.invoiceDate) errors.form = 'Invoice date is required';
    else if (header.dueDate && header.dueDate < header.invoiceDate) errors.form = 'Due date cannot be earlier than the invoice date';
    else if (lines.length === 0) errors.form = 'Add at least one line';
    lines.forEach((l, i) => {
        if (!l.description.trim()) errors.lines[l.key] = `Line ${i + 1}: describe what was bought`;
        else if (!(num(l.quantity) > 0)) errors.lines[l.key] = `Line ${i + 1}: quantity must be greater than zero`;
        else if (!(num(l.unit_price) > 0)) errors.lines[l.key] = `Line ${i + 1}: enter a price above zero`;
        else if (l.rate_override !== '' && (num(l.rate_override) < 0 || num(l.rate_override) > 100)) {
            errors.lines[l.key] = `Line ${i + 1}: GST % must be between 0 and 100`;
        }
    });
    const ro = roundOffError(roundOff, calc.total_before_round_off);
    if (!errors.form && ro) errors.form = ro;
    return errors;
}

export const hasErrors = (e: FormErrors): boolean => !!e.form || Object.keys(e.lines).length > 0;

export interface LinePayload {
    line_kind: 'product' | 'custom';
    item_id?: string;
    description: string;
    hsn_code?: string;
    quantity: number;
    unit_price: number;
    tax_mode: 'none' | 'rate';
    tax_code_id?: string;
    tax_rate?: number;
    rate_override?: number;
    account_id?: string;
}

export function toLinePayload(l: LineDraft): LinePayload {
    return {
        line_kind: l.item_id ? 'product' : 'custom',
        ...(l.item_id ? { item_id: l.item_id } : {}),
        description: l.description.trim(),
        ...(l.hsn_code.trim() ? { hsn_code: l.hsn_code.trim() } : {}),
        quantity: num(l.quantity),
        unit_price: num(l.unit_price),
        tax_mode: l.tax_mode,
        ...(l.tax_code_id ? { tax_code_id: l.tax_code_id } : {}),
        ...(l.tax_rate !== null ? { tax_rate: l.tax_rate } : {}),
        ...(l.rate_override !== '' ? { rate_override: num(l.rate_override) } : {}),
        ...(l.account_id ? { account_id: l.account_id } : {}),
    };
}

export interface InvoicePayload {
    invoice_date: string;
    due_date?: string;
    po_id?: string;
    attachment_url?: string;
    supply_type: SupplyType;
    round_off?: number;
    total_amount: number;
    lines: LinePayload[];
}

export function buildPayload(
    header: FormHeader,
    lines: LineDraft[],
    supply: SupplyType,
    calc: CalcResult,
    attachmentUrl?: string,
): InvoicePayload {
    return {
        invoice_date: header.invoiceDate,
        ...(header.dueDate ? { due_date: header.dueDate } : {}),
        ...(header.poId ? { po_id: header.poId } : {}),
        ...(attachmentUrl ? { attachment_url: attachmentUrl } : {}),
        supply_type: supply,
        ...(calc.round_off !== 0 ? { round_off: calc.round_off } : {}),
        total_amount: calc.total_amount,
        lines: lines.map(toLinePayload),
    };
}

/** Stored lines (or the implicit legacy line) back into editable drafts. */
export function draftsFromServer(rows: any[], taxCodes: TaxCodeOption[]): LineDraft[] {
    return (rows ?? []).map((r) => {
        const meta = r.metadata ?? {};
        const code = r.tax_code_id ? taxCodes.find((t) => t.id === r.tax_code_id) : undefined;
        const rate = Number(r.gst_rate) || 0;
        const codeRate = meta.tax_rate ?? code?.rate ?? null;
        return newLine({
            line_kind: r.item_id ? 'product' : 'custom',
            item_id: r.item_id ?? null,
            description: r.description ?? '',
            hsn_code: meta.hsn_code ?? '',
            quantity: String(r.quantity ?? 1),
            unit_price: String(r.unit_price ?? ''),
            tax_mode: rate > 0 ? 'rate' : 'none',
            tax_code_id: r.tax_code_id ?? null,
            tax_rate: rate > 0 ? (codeRate ?? rate) : null,
            // A stored override, or a rate with no tax code behind it, stays editable as a manual %.
            rate_override: meta.rate_override != null ? String(meta.rate_override) : rate > 0 && !r.tax_code_id ? String(rate) : '',
            account_id: r.account_id ?? null,
        });
    });
}

/** Bill statuses in which the invoice can still change (mirrors inventory-be; the server answers 409). */
export const EDITABLE_BILL_STATUSES = ['draft', 'pending', 'rejected'];

export function isInvoiceEditable(detail: { lines_editable?: boolean; metadata?: any } | null | undefined): boolean {
    if (!detail) return true;
    if (detail.lines_editable === false) return false;
    const status = detail.metadata?.accounting?.bill_status;
    return !status || EDITABLE_BILL_STATUSES.includes(String(status));
}

export interface AccountGroupDto {
    label: string;
    options: Array<{ id: string; code: string | null; name: string }>;
}

export interface SelectOption {
    value: string;
    label: string;
    group?: string;
}

/** Account groups from the server as flat Combobox options with their group label. */
export function accountSelectOptions(groups: AccountGroupDto[] | undefined): SelectOption[] {
    return (groups ?? []).flatMap((g) =>
        g.options.map((o) => ({ value: o.id, label: o.code ? `${o.code} ${o.name}` : o.name, group: g.label })),
    );
}

export function supplyLabel(s: SupplyType): string {
    return s === 'inter' ? 'IGST (other state)' : 'CGST + SGST (same state)';
}

/** Same flag Accounting enforces on the bill round-off (Pulse ff4a616f). */
export const BILL_ROUND_OFF_FLAG = 'action:accounting:bills:round_off';

export const DEBIT_NOTE_HINT = 'The Accounting bill is already approved or posted, so this invoice is read-only. To correct it, raise a debit note.';
