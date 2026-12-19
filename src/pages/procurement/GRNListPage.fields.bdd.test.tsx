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

describe('GRNListPage listing fields (Pulse 581fac23)', () => {
  it('Given a saved GRN, When listed, Then vendor, warehouse and the line count are shown', async () => {
    mockGetGRNs.mockResolvedValue([apiGRN()]);
    render(<GRNListPage />);
    await waitFor(() => screen.getByText('GRN-2026-0012'));
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Main WH')).toBeInTheDocument();
    expect(screen.getByText('2 lines')).toBeInTheDocument();
  });

  it('Given only goods_receipt_lines are returned, When listed, Then the lines are still counted', async () => {
    mockGetGRNs.mockResolvedValue([apiGRN({ line_count: undefined, grn_lines: undefined, goods_receipt_lines: [{ quantity_received: 5 }] })]);
    render(<GRNListPage />);
    await waitFor(() => screen.getByText('GRN-2026-0012'));
    expect(screen.getByText('1 lines')).toBeInTheDocument();
  });

  it('Given a GRN with no vendor, warehouse or lines, When listed, Then dashes and 0 lines are shown', async () => {
    mockGetGRNs.mockResolvedValue([apiGRN({ vendor: null, warehouse: null, line_count: 0, grn_lines: [] })]);
    render(<GRNListPage />);
    await waitFor(() => screen.getByText('GRN-2026-0012'));
    expect(screen.getByText('0 lines')).toBeInTheDocument();
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(2);
  });
});
