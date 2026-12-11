/**
 * Stock count helpers. Pure, no I/O.
 * Backend contract: Inventory BE `/v1/stock-counts` (flag submodule:inventory:stock_count).
 */
import type { BadgeTone } from '@so360/design-system';
import type { ShellContextType } from '@so360/shell-context';

export const STOCK_COUNT_FLAG = 'submodule:inventory:stock_count';

export type StockCountStatus = 'draft' | 'posted';

export const STOCK_COUNT_STATUS: Record<StockCountStatus, { label: string; tone: BadgeTone }> = {
    draft: { label: 'Draft', tone: 'warning' },
    posted: { label: 'Posted', tone: 'success' },
};

export interface StockCountLine {
    id: string;
    count_id: string;
    item_id: string;
    variant_id: string | null;
    item_name: string | null;
    sku: string | null;
    expected_qty: number;
    actual_qty: number | null;
    variance_qty: number | null;
    reason_code: string | null;
    unit_cost: number;
    variance_value: number | null;
    movement_id: string | null;
}

export interface StockCount {
    id: string;
    warehouse_id: string;
    count_date: string;
    status: StockCountStatus;
    counted_by: string | null;
    posted_at: string | null;
    posted_by: string | null;
    notes: string | null;
    owner_customer_id?: string | null;
    created_at: string;
    total_variance_value?: number;
    lines?: StockCountLine[];
}

export interface LossReason {
    code: string;
    label: string;
    is_active: boolean;
}

/** Only an explicit `true` turns the feature on (a missing bridge fn means off). */
export function isStockCountEnabled(shell: ShellContextType | null): boolean {
    try {
        return shell?.isFeatureEnabled?.(STOCK_COUNT_FLAG) === true;
    } catch {
        return false;
    }
}

/** Parse a counted-quantity entry: a non-negative number with at most 4 decimals, else null. */
export function parseCountedQty(raw: string): number | null {
    const text = raw.trim();
    if (text === '' || !/^\d+(\.\d{1,4})?$/.test(text)) return null;
    return Number(text);
}

/** Lines still waiting for a counted quantity. */
export function uncountedLines(lines: StockCountLine[]): StockCountLine[] {
    return lines.filter((l) => l.actual_qty === null || l.actual_qty === undefined);
}

/** Counted lines that came up short and have no loss reason (the BE refuses to post these). */
export function shortfallsWithoutReason(lines: StockCountLine[]): StockCountLine[] {
    return lines.filter((l) => (l.variance_qty ?? 0) < 0 && !l.reason_code);
}

/** Month key (YYYY-MM) of an ISO date, for the "posted this month" KPI. */
export const monthKey = (iso: string | null | undefined): string => (iso ? iso.slice(0, 7) : '');
