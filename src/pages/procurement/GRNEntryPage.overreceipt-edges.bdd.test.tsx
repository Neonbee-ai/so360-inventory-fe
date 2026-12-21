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

const poOf = (lines: any[]) => ({
  id: 'po-1', po_number: '2024-001', status: 'sent', vendor: { name: 'Acme Supplies' }, po_lines: lines,
});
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



const lineA = (quantity: number, received: number) => ({ id: 'line-1', item_id: 'item-1', quantity, received_quantity: received, description: 'Widget A' });
const lineB = (quantity: number, received: number) => ({ id: 'line-2', item_id: 'item-2', quantity, received_quantity: received, description: 'Widget B' });

const setReceivedFor = (name: string, v: string) =>
  fireEvent.change(screen.getByLabelText(`Received quantity for ${name}`), { target: { value: v } });
const post = async () => {
  fireEvent.change(screen.getByLabelText('Receiving Warehouse'), { target: { value: 'wh-1' } });
  fireEvent.submit(document.getElementById('grn-entry-form')!);
};
const blocked = async (text: RegExp | string = 'exceeds the outstanding quantity') => {
  await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining(String(text))));
  expect(mockCreateGRN).not.toHaveBeenCalled();
};

describe('GRNEntryPage over-receipt edge cases (Pulse 7ab0727d)', () => {
  it('Given 10 ordered and 6 received with no tolerance, When the form opens, Then "Max now" shows the 4 outstanding', async () => {
    await openForm();
    expect(screen.getByText(/Max now: 4/)).toBeInTheDocument();
  });

  it('Given a 25% tolerance, When the form opens, Then "Max now" includes the tolerance (6.5)', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 25 });
    await openForm();
    expect(screen.getByText(/Max now: 6.5/)).toBeInTheDocument();
  });

  it('Given the quantity is within the limit, When it is typed, Then no over-receipt alert is shown', async () => {
    await openForm();
    setReceivedFor('Widget A', '4');
    expect(screen.queryByText(/Received quantity exceeds the outstanding quantity/)).not.toBeInTheDocument();
  });

  it('Given 4 are outstanding, When 5 is typed, Then an inline alert shows the maximum allowed', async () => {
    await openForm();
    setReceivedFor('Widget A', '5');
    expect(screen.getByText(/Received quantity exceeds the outstanding quantity \(max 4\)/)).toBeInTheDocument();
  });

  it('Given the over quantity is corrected, When it is brought back to the limit, Then the alert goes away and the GRN posts', async () => {
    await openForm();
    setReceivedFor('Widget A', '5');
    setReceivedFor('Widget A', '4');
    expect(screen.queryByText(/Received quantity exceeds the outstanding quantity/)).not.toBeInTheDocument();
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it('Given no tolerance, When the block warning is shown, Then it does not mention a tolerance', async () => {
    await openForm();
    setReceivedFor('Widget A', '5');
    await post();
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect((toast.warning as any).mock.calls[0][0]).not.toMatch(/tolerance/);
    expect((toast.warning as any).mock.calls[0][0]).toContain('max 4');
    expect((toast.warning as any).mock.calls[0][0]).toContain('Widget A');
  });

  it('Given a 25% tolerance, When the block warning is shown, Then it mentions the tolerance', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 25 });
    await openForm();
    setReceivedFor('Widget A', '7');
    await post();
    await blocked('including 25% tolerance');
  });

  it('Given a 10% tolerance on 10 with 6 received, When exactly the limit 5 arrives, Then it posts', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 10 });
    await openForm();
    setReceivedFor('Widget A', '5');
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalledTimes(1));
  });

  it('Given a 10% tolerance on 10 with 6 received, When 5.1 arrives (just over the limit), Then it is blocked', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 10 });
    await openForm();
    setReceivedFor('Widget A', '5.1');
    await post();
    await blocked();
  });

  it('Given a fractional outstanding of 4, When 3.5 is received, Then it posts; 4.5 is blocked', async () => {
    await openForm();
    setReceivedFor('Widget A', '4.5');
    await post();
    await blocked();
    setReceivedFor('Widget A', '3.5');
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it.each([
    ['null', null],
    ['not a number', 'abc'],
    ['missing', undefined],
  ])('Given the tolerance setting is %s, When 5 is received against 4 outstanding, Then no tolerance is assumed and it is blocked', async (_l, pct) => {
    mockLogic.mockResolvedValue(pct === undefined ? {} : { asn_over_receipt_tolerance_pct: pct });
    await openForm();
    setReceivedFor('Widget A', '5');
    await post();
    await blocked();
  });

  it('Given the settings call resolves to nothing, When 4 is received, Then it posts with no tolerance', async () => {
    mockLogic.mockResolvedValue(null);
    await openForm();
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it('Given settings cannot be read, When exactly the outstanding quantity is received, Then it still posts', async () => {
    mockLogic.mockRejectedValue(new Error('403'));
    await openForm();
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  // The server treats a negative tolerance as 0; a negative setting must not
  // shrink the allowed quantity below the outstanding one.
  it('Given a negative tolerance setting, When exactly the outstanding 4 is received, Then it posts (negative tolerance counts as 0)', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: -10 });
    await openForm();
    setReceivedFor('Widget A', '4');
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
  });

  it('Given the PO line is already fully received, When 1 is received, Then it is blocked and the maximum is 0', async () => {
    mockGetPOs.mockResolvedValue([poOf([lineA(10, 10)])]);
    await openForm();
    expect(screen.getByText(/Max now: 0/)).toBeInTheDocument();
    setReceivedFor('Widget A', '1');
    await post();
    await blocked();
  });

  it('Given the PO line is already over-received (12 of 10), When 1 is received, Then it is blocked and the maximum never goes below 0', async () => {
    mockGetPOs.mockResolvedValue([poOf([lineA(10, 12)])]);
    await openForm();
    expect(screen.getByText(/Max now: 0/)).toBeInTheDocument();
    setReceivedFor('Widget A', '1');
    await post();
    await blocked();
  });

  it('Given a 10% tolerance and 11 of 10 already received, When 1 more is received, Then it is blocked (tolerance used up)', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: 10 });
    mockGetPOs.mockResolvedValue([poOf([lineA(10, 11)])]);
    await openForm();
    setReceivedFor('Widget A', '1');
    await post();
    await blocked();
  });

  it('Given two lines and only the second is over, When submitted, Then it is blocked naming the second line and nothing is sent', async () => {
    mockGetPOs.mockResolvedValue([poOf([lineA(10, 6), lineB(5, 0)])]);
    await openForm();
    setReceivedFor('Widget A', '4');
    setReceivedFor('Widget B', '6');
    await post();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('"Widget B"')));
    expect(mockCreateGRN).not.toHaveBeenCalled();
  });

  it('Given two lines and both are within limits, When submitted, Then the GRN is posted with both lines', async () => {
    mockGetPOs.mockResolvedValue([poOf([lineA(10, 6), lineB(5, 0)])]);
    await openForm();
    await post();
    await waitFor(() => expect(mockCreateGRN).toHaveBeenCalled());
    expect(mockCreateGRN.mock.calls[0][0].items).toHaveLength(2);
  });

  it('Given a line with a 10% tolerance when ordered is a numeric string, When the limit is computed, Then it still works', async () => {
    mockLogic.mockResolvedValue({ asn_over_receipt_tolerance_pct: '10' });
    mockGetPOs.mockResolvedValue([poOf([{ ...lineA(10, 0), quantity: '10', received_quantity: '0' }])]);
    await openForm();
    expect(screen.getByText(/Max now: 11/)).toBeInTheDocument();
  });
});
