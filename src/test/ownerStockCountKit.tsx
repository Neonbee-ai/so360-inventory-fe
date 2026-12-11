/**
 * Shared fixtures and a DataTable stand-in for the client-owned stock and stock-count BDD specs
 * (Pulse 99a2fc42, 192309db). The stock design-system stub renders no inline-editable cells, so the
 * count-sheet specs swap in EditableDataTable: a column carrying `editable` renders a text input
 * labelled with `editable.label` that commits on blur / Enter.
 */
import React from 'react';
import { vi } from 'vitest';
// importActual: the stub path IS the aliased '@so360/design-system' id, so a static import here deadlocks
// when a spec loads this kit from inside its own vi.mock('@so360/design-system') factory (CI hang).
const { DataTable: StubDataTable } = await vi.importActual<any>('./__mocks__/design-system');
import type { StockCount, StockCountLine } from '../utils/stockCounts';

export const OWN = 'own';
export const CLIENT_A = { id: 'cust-a', name: 'Acme Logistics', email: null as string | null };
export const CLIENT_B = { id: 'cust-b', name: 'Beta Traders', email: null as string | null };

export function makeLine(over: Partial<StockCountLine> = {}): StockCountLine {
  return {
    id: 'l1', count_id: 'c1', item_id: 'item-1', variant_id: null, item_name: 'Widget', sku: 'W-1',
    expected_qty: 10, actual_qty: null, variance_qty: null, reason_code: null, unit_cost: 5,
    variance_value: null, movement_id: null, ...over,
  };
}

export function makeCount(over: Partial<StockCount> = {}): StockCount {
  return {
    id: 'c1', warehouse_id: 'w1', count_date: '2026-12-01', status: 'draft', counted_by: null,
    posted_at: null, posted_by: null, notes: null, owner_customer_id: null,
    created_at: '2026-12-01T08:00:00Z', lines: [makeLine()], ...over,
  };
}

/** Error carrying an HTTP status, as thrown by inventoryService.request. */
export function httpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

export const EditableDataTable = (props: any) => {
  const { columns = [], rows = [], rowKey } = props;
  const editable = columns.filter((c: any) => c.editable);
  if (editable.length === 0 || rows.length === 0) return React.createElement(StubDataTable, props);
  const patched = columns.map((c: any) => (c.editable
    ? {
        ...c,
        render: (row: any) => React.createElement('input', {
          key: `${rowKey(row)}-${c.key}`,
          'aria-label': `${c.editable.label} for ${row.item_name ?? row.id}`,
          defaultValue: c.editable.getValue(row),
          onBlur: (e: any) => {
            if (e.target.value !== c.editable.getValue(row)) c.editable.onCommit(row, e.target.value);
          },
          onKeyDown: (e: any) => { if (e.key === 'Enter') e.currentTarget.blur(); },
        }),
      }
    : c));
  return React.createElement(StubDataTable, { ...props, columns: patched });
};

/** Formatters stand-in: identity dates, `$` currency, anything else stringified. */
export const formattersStub = new Proxy({} as Record<string, (v: unknown) => string>, {
  get: (_t, prop) => (prop === 'formatCurrency' ? (v: unknown) => `$${v}` : (v: unknown) => String(v ?? '')),
});
