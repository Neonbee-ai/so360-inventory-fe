import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { toast } from '@so360/design-system';

const mockGetPOs = vi.fn();
const mockGetLocations = vi.fn();
const mockCreateGRN = vi.fn();
const mockNotice = vi.fn();
const mockLogic = vi.fn();

vi.mock('../../services/procurementService', () => ({
  procurementService: { getPOs: (...a: any[]) => mockGetPOs(...a), createGRN: (...a: any[]) => mockCreateGRN(...a) },
}));
vi.mock('../../services/inventoryService', () => ({
  inventoryService: { getLocations: (...a: any[]) => mockGetLocations(...a), getOrgDefaultLogic: (...a: any[]) => mockLogic(...a), getOrgId: () => 'org-1' },
}));
vi.mock('../../services/receivingService', () => ({
  receivingService: { expectedReceipt: (...a: any[]) => mockNotice(...a) },
  DIRECT_TO_SITE_FLAG: 'action:inventory:procurement:direct_to_site_receipt',
  SERVICE_ACCEPTANCE_FLAG: 'action:inventory:procurement:service_acceptance',
}));

import GRNEntryPage from './GRNEntryPage';

const po = {
  id: 'po-1', po_number: '2024-001', status: 'sent', vendor: { name: 'Acme Supplies' },
  po_lines: [{ id: 'line-1', item_id: 'item-1', quantity: 10, received_quantity: 6, description: 'Widget A' }],
};

async function openForm() {
  render(<GRNEntryPage />);
  await waitFor(() => expect(screen.getByText('Acme Supplies')).toBeInTheDocument());
  fireEvent.click(screen.getByText('#PO-2024-001'));
  await waitFor(() => expect(screen.getByText(/GRN Number/i)).toBeInTheDocument());
  fireEvent.change(screen.getByPlaceholderText(/GRN-2024-001/i), { target: { value: 'GRN-R-1' } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetPOs.mockResolvedValue([po]);
  mockGetLocations.mockResolvedValue([{ id: 'wh-1', name: 'Main Warehouse' }]);
  mockCreateGRN.mockResolvedValue({ id: 'grn-new' });
  mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 0 });
  vi.spyOn(toast, 'success').mockReturnValue('t');
  vi.spyOn(toast, 'error').mockReturnValue('t');
  vi.spyOn(toast, 'warning').mockReturnValue('t');
  vi.stubGlobal('location', { ...window.location, reload: vi.fn(), search: '' });
});
afterEach(() => vi.unstubAllGlobals());


const setReceived = (v: string) =>
  fireEvent.change(screen.getByLabelText('Received quantity for Widget A'), { target: { value: v } });
const post = async () => {
  fireEvent.change(screen.getByLabelText('Receiving Warehouse'), { target: { value: 'wh-1' } });
  fireEvent.submit(document.getElementById('grn-entry-form')!);
};

describe('GRNEntryPage over-receipt control (Pulse 7ab0727d)', () => {
  it('Given 4 are outstanding, When exactly 4 is received, Then the GRN is posted', async () => {
    await openForm();
    setReceived('4');
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it('Given 4 are outstanding, When 5 is received (over by 1), Then it is blocked with a warning and nothing is sent', async () => {
    await openForm();
    setReceived('5');
    await post();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('exceeds the outstanding quantity')));
    expect(mockCreateGRN).not.toHaveBeenCalled();
  });

  it('Given 6 of 10 were received on an earlier GRN, When the form opens, Then it pre-fills the 4 remaining, not the 10 ordered', async () => {
    await openForm();
    expect((screen.getByLabelText('Received quantity for Widget A') as HTMLInputElement).value).toBe('4');
  });

  // SAP over-delivery tolerance: % of the PO line quantity, cumulative.
  // 10 ordered, 25% → total receipts up to 12.5; 6 already in → 6.5 more now.
  it('Given a 25% tolerance on 10 ordered with 6 received, When 6 more arrive (cumulative 12 <= 12.5), Then it is allowed', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 25 });
    await openForm();
    setReceived('6');
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it('Given a 25% tolerance on 10 ordered with 6 received, When 7 more arrive (cumulative 13 > 12.5), Then it is blocked', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 25 });
    await openForm();
    setReceived('7');
    await post();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('max 6.5')));
    expect(mockCreateGRN).not.toHaveBeenCalled();
  });

  it('Given settings cannot be read, When 5 is received against 4 outstanding, Then no tolerance is assumed and it is blocked', async () => {
    mockLogic.mockRejectedValue(new Error('403'));
    await openForm();
    setReceived('5');
    await post();
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(mockCreateGRN).not.toHaveBeenCalled();
  });
});
