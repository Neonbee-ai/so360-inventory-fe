import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockGetGRNs = vi.fn();
const mockNavigate = vi.fn();
const mockUseShellBridge = vi.fn();

vi.mock('@so360/shell-context', () => ({
  useShellBridge: (...args: any[]) => mockUseShellBridge(...args),
}));

vi.mock('../../services/procurementService', () => ({
  procurementService: { getGRNs: (...args: any[]) => mockGetGRNs(...args) },
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

vi.mock('../../utils/formatters', () => ({
  useInventoryFormatters: () => ({
    // Date-only primitives — this factory is a CLOSED LIST, so a component that
    // adopts formatters.businessToday()/toBusinessDate() throws here otherwise.
    toBusinessDate: (d: any) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)),
    businessToday: () => '2026-09-15',
    startOfBusinessDayUtc: (d: string) => new Date(`${d}T00:00:00Z`),
    endOfBusinessDayUtcExclusive: (d: string) => new Date(`${d}T00:00:00Z`),
    formatDate: (d: string, _opts?: any) => d ?? '',
    formatDateTime: (d: string) => d ?? '',
    formatCurrency: (v: number) => `$${v}`,
    formatNumber: (n: number) => String(n),
    currency: 'USD',
    locale: 'en-US',
    timezone: 'UTC',
  }),
  useInventoryCurrencySymbol: () => '$',
}));

import GRNListPage from './GRNListPage';

const shell = () => ({ effectiveFlagsLoaded: true, permissionsLoaded: true, hasPermission: () => true, getFeatureState: () => 'enabled' });

// Shape the API actually returns: vendor and warehouse at the top level, lines as grn_lines + line_count.
const apiGRN = (o: any = {}) => ({
  id: 'grn-12345678', grn_number: 'GRN-2026-0012', created_at: new Date().toISOString(),
  po: { po_number: 'PO-2026-0012' },
  vendor: { name: 'Acme Corp' }, warehouse: { name: 'Main WH' },
  line_count: 2, grn_lines: [{ quantity_received: 1 }, { quantity_received: 3 }], ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUseShellBridge.mockReturnValue(shell());
});

describe('GRNListPage listing field edge cases (Pulse 581fac23)', () => {
  const open = async (rows: any[]) => {
    mockGetGRNs.mockResolvedValue(rows);
    render(<GRNListPage />);
    await waitFor(() => screen.getByText(rows[0].grn_number));
  };

  it('Given the GRN has a vendor and the PO carries another, When listed, Then the GRN-level vendor is shown', async () => {
    await open([apiGRN({ po: { po_number: 'PO-1', vendor: { name: 'PO Vendor' } } })]);
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.queryByText('PO Vendor')).not.toBeInTheDocument();
  });

  it('Given the GRN has no vendor but the PO does (older API), When listed, Then the PO vendor is shown', async () => {
    await open([apiGRN({ vendor: null, po: { po_number: 'PO-1', vendor: { name: 'PO Vendor' } } })]);
    expect(screen.getByText('PO Vendor')).toBeInTheDocument();
  });

  it('Given the GRN has no PO, When listed, Then the PO column shows N/A and nothing crashes', async () => {
    await open([apiGRN({ po: undefined })]);
    expect(screen.getByText('#N/A')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('Given the vendor is missing everywhere, When listed, Then a dash is shown in the Vendor column', async () => {
    await open([apiGRN({ vendor: undefined, warehouse: { name: 'Main WH' } })]);
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Main WH')).toBeInTheDocument();
  });

  it('Given only the warehouse is null, When listed, Then vendor still shows and the warehouse is a dash', async () => {
    await open([apiGRN({ warehouse: null })]);
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(1);
  });

  it('Given line_count is 0 but the list also carries no lines, When listed, Then it shows 0 lines', async () => {
    await open([apiGRN({ line_count: 0, grn_lines: undefined })]);
    expect(screen.getByText('0 lines')).toBeInTheDocument();
  });

  it('Given neither line_count nor any lines are returned, When listed, Then it shows 0 lines', async () => {
    await open([apiGRN({ line_count: undefined, grn_lines: undefined, goods_receipt_lines: undefined })]);
    expect(screen.getByText('0 lines')).toBeInTheDocument();
  });

  it('Given line_count disagrees with the embedded lines, When listed, Then the server line_count wins', async () => {
    await open([apiGRN({ line_count: 7, grn_lines: [{ quantity_received: 1 }] })]);
    expect(screen.getByText('7 lines')).toBeInTheDocument();
  });

  it('Given both grn_lines and goods_receipt_lines are present, When counting lines without line_count, Then grn_lines is used', async () => {
    await open([apiGRN({ line_count: undefined, grn_lines: [{ quantity_received: 1 }], goods_receipt_lines: [{ quantity_received: 1 }, { quantity_received: 1 }, { quantity_received: 1 }] })]);
    expect(screen.getByText('1 lines')).toBeInTheDocument();
  });

  it('Given several GRNs, When listed, Then each row shows its own vendor, warehouse and line count', async () => {
    await open([
      apiGRN(),
      apiGRN({ id: 'grn-2', grn_number: 'GRN-2026-0013', vendor: { name: 'Beta Ltd' }, warehouse: { name: 'Dubai WH' }, line_count: 5, grn_lines: [] }),
    ]);
    expect(screen.getByText('Beta Ltd')).toBeInTheDocument();
    expect(screen.getByText('Dubai WH')).toBeInTheDocument();
    expect(screen.getByText('5 lines')).toBeInTheDocument();
    expect(screen.getByText('2 lines')).toBeInTheDocument();
  });

  it('Given the search term matches a GRN-level vendor name, When typed, Then only that GRN remains', async () => {
    await open([
      apiGRN(),
      apiGRN({ id: 'grn-2', grn_number: 'GRN-2026-0013', vendor: { name: 'Beta Ltd' } }),
    ]);
    fireEvent.change(screen.getByPlaceholderText('Search by GRN number, PO, or vendor...'), { target: { value: 'beta' } });
    await waitFor(() => expect(screen.queryByText('GRN-2026-0012')).not.toBeInTheDocument());
    expect(screen.getByText('GRN-2026-0013')).toBeInTheDocument();
  });

  it('Given a GRN without a vendor anywhere, When a search term is typed, Then the row is filtered out without crashing', async () => {
    await open([
      apiGRN({ vendor: null, po: { po_number: 'PO-1' } }),
      apiGRN({ id: 'grn-2', grn_number: 'GRN-2026-0013', vendor: { name: 'Beta Ltd' } }),
    ]);
    fireEvent.change(screen.getByPlaceholderText('Search by GRN number, PO, or vendor...'), { target: { value: 'beta' } });
    await waitFor(() => expect(screen.queryByText('GRN-2026-0012')).not.toBeInTheDocument());
    expect(screen.getByText('GRN-2026-0013')).toBeInTheDocument();
  });

  it('Given lines in both shapes with string and missing quantities, When listed, Then the Total Items Received KPI sums them numerically', async () => {
    await open([
      apiGRN({ grn_lines: [{ quantity_received: '2' }, { quantity_received: null }], line_count: 2 }),
      apiGRN({ id: 'grn-2', grn_number: 'GRN-2026-0013', line_count: undefined, grn_lines: undefined, goods_receipt_lines: [{ quantity_received: 5 }] }),
    ]);
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('Given no GRNs, When listed, Then the empty state is shown', async () => {
    mockGetGRNs.mockResolvedValue([]);
    render(<GRNListPage />);
    await waitFor(() => expect(screen.getByText('No goods receipt notes found.')).toBeInTheDocument());
  });
});
