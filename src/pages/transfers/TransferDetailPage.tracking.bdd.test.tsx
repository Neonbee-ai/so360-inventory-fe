/**
 * Transfer detail: ship and receive of serial/batch-tracked lines — BDD specs (Pulse 7985b8e1, W1.16).
 * Covers: tracked ship opens a picker loaded from the source warehouse; FE validation mirrors the BE
 * and blocks the call; receive prefills what is still in transit and sends the same serials/batches;
 * partial receive; server coded errors are shown; untracked flow is unchanged.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({
  get: vi.fn(), ship: vi.fn(), receive: vi.fn(), cancel: vi.fn(), availableTracking: vi.fn(), navigate: vi.fn(),
}));

vi.mock('../../services/stockTransferService', () => ({
  stockTransferService: {
    get: (...a: any[]) => h.get(...a), ship: (...a: any[]) => h.ship(...a), receive: (...a: any[]) => h.receive(...a),
    cancel: (...a: any[]) => h.cancel(...a), availableTracking: (...a: any[]) => h.availableTracking(...a),
  },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => h.navigate, useParams: () => ({ id: 't1' }) }));
vi.mock('@so360/shell-context', () => ({ useShellBridge: () => ({ effectiveFlagsLoaded: true, isFeatureEnabled: () => false }), useVocabulary: () => ({ t: (_k: string, d: string) => d }) }));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => `D:${d}`, formatDateTime: (d: string) => `DT:${d}` }) }));

import TransferDetailPage from './TransferDetailPage';

const track = (over: Record<string, any> = {}) => ({
  serial_id: null, serial_number: null, batch_id: null, batch_number: null, quantity: 1, quantity_received: 0, quantity_returned: 0, ...over,
});
const serialLine = (over: Record<string, any> = {}) => ({
  id: 'l1', item_id: 'i1', item: { id: 'i1', name: 'Router', sku: 'RT' }, quantity: 2, quantity_shipped: 0, quantity_received: 0,
  quantity_returned: 0, quantity_in_transit: 0, tracking_mode: 'serial', tracking: [], ...over,
});
const inTransitSerialLine = (over: Record<string, any> = {}) => serialLine({
  quantity_shipped: 2, quantity_in_transit: 2,
  tracking: [track({ serial_id: 's1', serial_number: 'SN-1' }), track({ serial_id: 's2', serial_number: 'SN-2' })], ...over,
});
const batchLine = (over: Record<string, any> = {}) => ({
  id: 'l2', item_id: 'i2', item: { id: 'i2', name: 'Paint', sku: 'PT' }, quantity: 10, quantity_shipped: 10, quantity_received: 0,
  quantity_returned: 0, quantity_in_transit: 10, tracking_mode: 'batch',
  tracking: [track({ batch_id: 'b1', batch_number: 'LOT-1', quantity: 6 }), track({ batch_id: 'b2', batch_number: 'LOT-2', quantity: 4 })], ...over,
});
const plainLine = (over: Record<string, any> = {}) => ({
  id: 'l3', item_id: 'i3', item: { id: 'i3', name: 'Pallet jack', sku: 'PJ' }, quantity: 5, quantity_shipped: 0, quantity_received: 0,
  quantity_returned: 0, quantity_in_transit: 0, tracking_mode: 'unit', tracking: [], ...over,
});
const transfer = (status: string, lines: any[]) => ({
  id: 't1', transfer_number: 'TR-0001', status, from_warehouse_id: 'wh-a', to_warehouse_id: 'wh-b',
  from_warehouse_name: 'Dubai DC', to_warehouse_name: 'Abu Dhabi DC', created_at: '2026-12-01', lines,
});
const lastButton = (name: string) => { const b = screen.getAllByRole('button', { name }); return b[b.length - 1]; };

describe('TransferDetailPage: tracked ship', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { vi.clearAllMocks(); confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true); });
  afterEach(() => confirmSpy.mockRestore());

  it('Given a draft with a serial line / When Ship is chosen / Then the pickable serials are loaded for that item at the source warehouse and nothing ships yet', async () => {
    h.get.mockResolvedValue(transfer('draft', [serialLine()]));
    h.availableTracking.mockResolvedValue({ tracking_mode: 'serial', batches: [], serials: [{ serial_id: 's1', serial_number: 'SN-1' }, { serial_id: 's2', serial_number: 'SN-2' }] });
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    await waitFor(() => expect(h.availableTracking).toHaveBeenCalledWith('i1', 'wh-a'));
    expect(h.ship).not.toHaveBeenCalled();
  });

  it('Given the serial picker is open / When Ship is confirmed with no serial chosen / Then a message about serial numbers is shown and the ship call is not made', async () => {
    h.get.mockResolvedValue(transfer('draft', [serialLine()]));
    h.availableTracking.mockResolvedValue({ tracking_mode: 'serial', batches: [], serials: [{ serial_id: 's1', serial_number: 'SN-1' }] });
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    await waitFor(() => expect(h.availableTracking).toHaveBeenCalled());
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Ship' }).length).toBeGreaterThan(1));
    fireEvent.click(lastButton('Ship'));
    expect(await screen.findByText(/serial numbers? for Router/i)).toBeInTheDocument();
    expect(h.ship).not.toHaveBeenCalled();
  });

  it('Given a batch line whose batch has too little on hand / When the quantity is entered and Ship confirmed / Then the batch shortfall is shown and nothing ships', async () => {
    h.get.mockResolvedValue(transfer('draft', [batchLine({ quantity_shipped: 0, quantity_in_transit: 0, tracking: [], quantity: 10 })]));
    h.availableTracking.mockResolvedValue({ tracking_mode: 'batch', serials: [], batches: [{ batch_id: 'b1', batch_number: 'LOT-1', expiry_date: null, available: 3 }] });
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    const qty = await screen.findByLabelText(/LOT-1/);
    fireEvent.change(qty, { target: { value: '10' } });
    fireEvent.click(lastButton('Ship'));
    expect(await screen.findByText(/only 3 available for Paint/i)).toBeInTheDocument();
    expect(h.ship).not.toHaveBeenCalled();
  });

  it('Given a batch line / When the batch quantity matches the line and is within stock / Then ship is called with that batch and quantity', async () => {
    h.get.mockResolvedValue(transfer('draft', [batchLine({ quantity_shipped: 0, quantity_in_transit: 0, tracking: [], quantity: 4 })]));
    h.availableTracking.mockResolvedValue({ tracking_mode: 'batch', serials: [], batches: [{ batch_id: 'b1', batch_number: 'LOT-1', expiry_date: null, available: 9 }] });
    h.ship.mockResolvedValue(transfer('in_transit', [batchLine({ quantity: 4, quantity_shipped: 4, quantity_in_transit: 4 })]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    fireEvent.change(await screen.findByLabelText(/LOT-1/), { target: { value: '4' } });
    fireEvent.click(lastButton('Ship'));
    await waitFor(() => expect(h.ship).toHaveBeenCalledTimes(1));
    expect(h.ship).toHaveBeenCalledWith('t1', expect.stringMatching(/.+/), [{ line_id: 'l2', batches: [{ batch_id: 'b1', quantity: 4 }] }]);
  });

  it('Given the pickable serials cannot be loaded / When Ship is chosen / Then an error is shown and nothing ships', async () => {
    h.get.mockResolvedValue(transfer('draft', [serialLine()]));
    h.availableTracking.mockRejectedValue(new Error('Could not load serials'));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    expect(await screen.findByText(/Could not load serials/)).toBeInTheDocument();
    expect(h.ship).not.toHaveBeenCalled();
  });

  it('Given the server rejects a serial as not at the source / When Ship fails / Then the server reason is shown and the transfer stays a draft', async () => {
    h.get.mockResolvedValue(transfer('draft', [batchLine({ quantity_shipped: 0, quantity_in_transit: 0, tracking: [], quantity: 2 })]));
    h.availableTracking.mockResolvedValue({ tracking_mode: 'batch', serials: [], batches: [{ batch_id: 'b1', batch_number: 'LOT-1', expiry_date: null, available: 9 }] });
    h.ship.mockRejectedValue(new Error('Batch LOT-1 changed since it was loaded'));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    fireEvent.change(await screen.findByLabelText(/LOT-1/), { target: { value: '2' } });
    fireEvent.click(lastButton('Ship'));
    expect(await screen.findByText('Batch LOT-1 changed since it was loaded')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Receive' })).not.toBeInTheDocument();
  });

  it('Given a draft with only untracked lines / When Ship is confirmed / Then no serial or batch lookup happens and ship is called without tracking lines', async () => {
    h.get.mockResolvedValue(transfer('draft', [plainLine()]));
    h.ship.mockResolvedValue(transfer('in_transit', [plainLine({ quantity_shipped: 5, quantity_in_transit: 5 })]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
    await waitFor(() => expect(h.ship).toHaveBeenCalledTimes(1));
    expect(h.ship).toHaveBeenCalledWith('t1', expect.stringMatching(/.+/));
    expect(h.availableTracking).not.toHaveBeenCalled();
  });
});

describe('TransferDetailPage: tracked receive', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('Given two serials in transit / When the receive dialog is confirmed untouched / Then the same two serials are received with the full quantity', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [inTransitSerialLine()]));
    h.receive.mockResolvedValue(transfer('received', [inTransitSerialLine({ quantity_received: 2, quantity_in_transit: 0 })]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    await screen.findByLabelText(/Quantity to receive for Router/);
    fireEvent.click(lastButton('Receive'));
    await waitFor(() => expect(h.receive).toHaveBeenCalledTimes(1));
    expect(h.receive).toHaveBeenCalledWith('t1', [{ line_id: 'l1', quantity: 2, serial_numbers: ['SN-1', 'SN-2'] }], expect.stringMatching(/.+/));
  });

  it('Given two serials in transit / When the quantity is lowered to 1 while both serials stay selected / Then it asks for exactly 1 serial and nothing is received', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [inTransitSerialLine()]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    fireEvent.change(await screen.findByLabelText(/Quantity to receive for Router/), { target: { value: '1' } });
    fireEvent.click(lastButton('Receive'));
    expect(await screen.findByText(/exactly 1 serial number/i)).toBeInTheDocument();
    expect(h.receive).not.toHaveBeenCalled();
  });

  it('Given one of two serials was already received / When the dialog opens / Then only the remaining serial is offered and received', async () => {
    const l = inTransitSerialLine({
      quantity_received: 1, quantity_in_transit: 1,
      tracking: [track({ serial_id: 's1', serial_number: 'SN-1', quantity_received: 1 }), track({ serial_id: 's2', serial_number: 'SN-2' })],
    });
    h.get.mockResolvedValue(transfer('in_transit', [l]));
    h.receive.mockResolvedValue(transfer('received', [l]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    expect(await screen.findByLabelText(/Quantity to receive for Router/)).toHaveValue(1);
    fireEvent.click(lastButton('Receive'));
    await waitFor(() => expect(h.receive).toHaveBeenCalledTimes(1));
    expect(h.receive.mock.calls[0][1]).toEqual([{ line_id: 'l1', quantity: 1, serial_numbers: ['SN-2'] }]);
  });

  it('Given a batch line with 10 in transit across two batches / When the dialog is confirmed untouched / Then both batches are received with their full quantities', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [batchLine()]));
    h.receive.mockResolvedValue(transfer('received', [batchLine({ quantity_received: 10, quantity_in_transit: 0 })]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    await screen.findByLabelText(/Quantity to receive for Paint/);
    fireEvent.click(lastButton('Receive'));
    await waitFor(() => expect(h.receive).toHaveBeenCalledTimes(1));
    expect(h.receive.mock.calls[0][1]).toEqual([
      { line_id: 'l2', quantity: 10, batches: [{ batch_id: 'b1', quantity: 6 }, { batch_id: 'b2', quantity: 4 }] },
    ]);
  });

  it('Given a batch line / When the received quantity is 5 but the batches still add up to 10 / Then it is blocked with an add-up message', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [batchLine()]));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    fireEvent.change(await screen.findByLabelText(/Quantity to receive for Paint/), { target: { value: '5' } });
    fireEvent.click(lastButton('Receive'));
    expect(await screen.findByText(/add up to 5/i)).toBeInTheDocument();
    expect(h.receive).not.toHaveBeenCalled();
  });

  it('Given the server says a serial is not in transit / When receive is confirmed / Then the server reason is shown', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [inTransitSerialLine()]));
    h.receive.mockRejectedValue(new Error('SN-2 is not in transit on this transfer'));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    await screen.findByLabelText(/Quantity to receive for Router/);
    fireEvent.click(lastButton('Receive'));
    expect(await screen.findByText('SN-2 is not in transit on this transfer')).toBeInTheDocument();
  });

  it('Given a transfer with an untracked line next to a serial line / When received / Then the untracked line carries no serials or batches', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [inTransitSerialLine(), plainLine({ quantity_shipped: 5, quantity_in_transit: 5 })]));
    h.receive.mockResolvedValue(transfer('received', []));
    render(<TransferDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
    await screen.findByLabelText(/Quantity to receive for Pallet jack/);
    fireEvent.click(lastButton('Receive'));
    await waitFor(() => expect(h.receive).toHaveBeenCalledTimes(1));
    const sent = h.receive.mock.calls[0][1];
    expect(sent.find((l: any) => l.line_id === 'l3')).toEqual({ line_id: 'l3', quantity: 5 });
    expect(sent.find((l: any) => l.line_id === 'l1').serial_numbers).toEqual(['SN-1', 'SN-2']);
  });
});

describe('TransferDetailPage: tracking on the record', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('Given a shipped serial line / When the record is shown / Then its serial numbers are visible', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [inTransitSerialLine()]));
    render(<TransferDetailPage />);
    await screen.findByText('Router');
    expect(screen.getByText(/SN-1/)).toBeInTheDocument();
    expect(screen.getByText(/SN-2/)).toBeInTheDocument();
  });

  it('Given a shipped batch line / When the record is shown / Then its batch numbers are visible', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [batchLine()]));
    render(<TransferDetailPage />);
    await screen.findByText('Paint');
    expect(screen.getByText(/LOT-1/)).toBeInTheDocument();
    expect(screen.getByText(/LOT-2/)).toBeInTheDocument();
  });

  it('Given an untracked line / When the record is shown / Then no serial or batch text is invented', async () => {
    h.get.mockResolvedValue(transfer('in_transit', [plainLine({ quantity_shipped: 5, quantity_in_transit: 5 })]));
    render(<TransferDetailPage />);
    await screen.findByText('Pallet jack');
    expect(screen.queryByText(/SN-|LOT-/)).not.toBeInTheDocument();
  });
});
