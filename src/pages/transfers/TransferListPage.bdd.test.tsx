/**
 * Transfers list — BDD specs (Pulse 830c44e5): status tabs, rows, empty/error, navigation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({ list: vi.fn(), navigate: vi.fn() }));

vi.mock('../../services/stockTransferService', () => ({ stockTransferService: { list: (...a: any[]) => h.list(...a) } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => h.navigate }));
vi.mock('@so360/shell-context', () => ({ useShellBridge: () => ({ effectiveFlagsLoaded: true, isFeatureEnabled: () => false }), useVocabulary: () => ({ t: (_k: string, d: string) => d }) }));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => `D:${d}`, formatDateTime: (d: string) => `DT:${d}` }) }));

import TransferListPage from './TransferListPage';

const row = (over: Record<string, any> = {}) => ({
  id: 't1', transfer_number: 'TR-0001', status: 'in_transit', from_warehouse_id: 'a', to_warehouse_id: 'b',
  from_warehouse_name: 'Dubai DC', to_warehouse_name: 'Abu Dhabi DC', line_count: 2, total_quantity: 15, expected_at: null, created_at: '2026-12-01', ...over,
});

describe('TransferListPage', () => {
  beforeEach(() => { vi.clearAllMocks(); h.list.mockResolvedValue({ data: [row()], total: 1 }); });

  it('Given the page opens / When it renders / Then it offers Draft, In transit and Received tabs with In transit selected', async () => {
    render(<TransferListPage />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Draft', 'In transit', 'Received']);
    expect(screen.getByRole('tab', { name: 'In transit' })).toHaveAttribute('aria-selected', 'true');
  });

  it('Given the page opens / When it loads / Then transfers of the in_transit status are requested', async () => {
    render(<TransferListPage />);
    await waitFor(() => expect(h.list).toHaveBeenCalledWith('in_transit'));
  });

  it('Given the list is shown / When the Draft tab is clicked / Then draft transfers are requested', async () => {
    render(<TransferListPage />);
    await screen.findByText('TR-0001');
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await waitFor(() => expect(h.list).toHaveBeenLastCalledWith('draft'));
  });

  it('Given the list is shown / When the Received tab is clicked / Then received transfers are requested', async () => {
    render(<TransferListPage />);
    await screen.findByText('TR-0001');
    fireEvent.click(screen.getByRole('tab', { name: 'Received' }));
    await waitFor(() => expect(h.list).toHaveBeenLastCalledWith('received'));
  });

  it('Given a transfer with 2 lines and 15 units When listed / Then number, route, lines, quantity and status badge show', async () => {
    render(<TransferListPage />);
    expect(await screen.findByText('TR-0001')).toBeInTheDocument();
    expect(screen.getByText('Dubai DC')).toBeInTheDocument();
    expect(screen.getByText('Abu Dhabi DC')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getAllByText('In transit').length).toBeGreaterThan(1); // tab + badge
  });

  it('Given no transfers in the stage / When listed / Then an empty state is shown', async () => {
    h.list.mockResolvedValue({ data: [], total: 0 });
    render(<TransferListPage />);
    expect(await screen.findByText('No transfers in this stage.')).toBeInTheDocument();
  });

  it('Given the request fails / When listed / Then the error message is shown, not a blank page', async () => {
    h.list.mockRejectedValue(new Error('Server unavailable'));
    render(<TransferListPage />);
    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();
  });

  it('Given a transfer row / When it is clicked / Then the detail page opens', async () => {
    render(<TransferListPage />);
    fireEvent.click(await screen.findByText('TR-0001'));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers/t1');
  });

  it('Given the page / When New transfer is clicked / Then the form opens', async () => {
    render(<TransferListPage />);
    fireEvent.click(await screen.findByRole('button', { name: /new transfer/i }));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers/new');
  });
});
