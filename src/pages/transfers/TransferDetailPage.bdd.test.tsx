/**
 * Transfer detail — BDD specs (Pulse 830c44e5): actions by status, receive rules, errors.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({
  get: vi.fn(), ship: vi.fn(), receive: vi.fn(), cancel: vi.fn(), navigate: vi.fn(),
}));

vi.mock('../../services/stockTransferService', () => ({
  stockTransferService: { get: (...a: any[]) => h.get(...a), ship: (...a: any[]) => h.ship(...a), receive: (...a: any[]) => h.receive(...a), cancel: (...a: any[]) => h.cancel(...a) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => h.navigate, useParams: () => ({ id: 't1' }) }));
vi.mock('@so360/shell-context', () => ({ useShellBridge: () => ({ effectiveFlagsLoaded: true, isFeatureEnabled: () => false }), useVocabulary: () => ({ t: (_k: string, d: string) => d }) }));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => `D:${d}`, formatDateTime: (d: string) => `DT:${d}` }) }));

import TransferDetailPage from './TransferDetailPage';

const line = (over: Record<string, any> = {}) => ({
  id: 'l1', item_id: 'i1', item: { id: 'i1', name: 'Pallet jack', sku: 'PJ-1' }, quantity: 10, quantity_shipped: 10, quantity_received: 0, quantity_returned: 0, quantity_in_transit: 10, ...over,
});
const transfer = (status: string, lines = [line()]) => ({
  id: 't1', transfer_number: 'TR-0001', status, from_warehouse_id: 'a', to_warehouse_id: 'b', from_warehouse_name: 'Dubai DC', to_warehouse_name: 'Abu Dhabi DC', created_at: '2026-12-01', lines,
});

describe('TransferDetailPage', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { vi.clearAllMocks(); confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true); });
  afterEach(() => confirmSpy.mockRestore());

  describe('actions by status', () => {
    it('Given a draft / When shown / Then Ship is the primary action and Cancel transfer is available, Receive is not', async () => {
      h.get.mockResolvedValue(transfer('draft'));
      render(<TransferDetailPage />);
      expect(await screen.findByRole('button', { name: 'Ship' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Receive' })).not.toBeInTheDocument();
    });

    it('Given an in-transit transfer / When shown / Then Receive is the primary action and Cancel transfer is available, Ship is not', async () => {
      h.get.mockResolvedValue(transfer('in_transit'));
      render(<TransferDetailPage />);
      expect(await screen.findByRole('button', { name: 'Receive' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Ship' })).not.toBeInTheDocument();
    });

    it.each(['received', 'cancelled'])('Given a %s transfer / When shown / Then no Ship, Receive or Cancel action is offered', async (status) => {
      h.get.mockResolvedValue(transfer(status, [line({ quantity_in_transit: 0 })]));
      render(<TransferDetailPage />);
      await screen.findByText('TR-0001');
      for (const name of ['Ship', 'Receive', 'Cancel transfer']) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
      }
    });

    it('Given an in-transit transfer / When shown / Then in-transit quantity is visible per line', async () => {
      h.get.mockResolvedValue(transfer('in_transit', [line({ quantity_received: 4, quantity_in_transit: 6 })]));
      render(<TransferDetailPage />);
      await screen.findByText('Pallet jack');
      expect(screen.getByText('In transit', { selector: 'th, [role=columnheader]' })).toBeInTheDocument();
      expect(screen.getByText('6')).toBeInTheDocument();
    });
  });

  describe('ship', () => {
    it('Given a draft / When Ship is confirmed / Then the ship call is made once with an idempotency key and the new status shows', async () => {
      h.get.mockResolvedValue(transfer('draft'));
      h.ship.mockResolvedValue(transfer('in_transit'));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
      await waitFor(() => expect(h.ship).toHaveBeenCalledTimes(1));
      expect(h.ship).toHaveBeenCalledWith('t1', expect.stringMatching(/.+/));
      expect(await screen.findByRole('button', { name: 'Receive' })).toBeInTheDocument();
    });

    it('Given a draft / When the ship confirmation is declined / Then nothing is shipped', async () => {
      confirmSpy.mockReturnValue(false);
      h.get.mockResolvedValue(transfer('draft'));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
      await new Promise((r) => setTimeout(r, 20));
      expect(h.ship).not.toHaveBeenCalled();
    });

    it('Given the source lacks stock / When Ship fails / Then the error is shown and the transfer stays a draft', async () => {
      h.get.mockResolvedValue(transfer('draft'));
      h.ship.mockRejectedValue(new Error('Insufficient stock available in source warehouse'));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Ship' }));
      expect(await screen.findByText('Insufficient stock available in source warehouse')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ship' })).toBeInTheDocument();
    });
  });

  describe('receive', () => {
    const openReceive = async () => {
      h.get.mockResolvedValue(transfer('in_transit', [line({ quantity_in_transit: 10 })]));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
      return screen.findByLabelText(/Quantity to receive for Pallet jack/);
    };

    it('Given 10 in transit / When the receive dialog opens / Then the quantity is prefilled with the full in-transit amount', async () => {
      const input = await openReceive();
      expect(input).toHaveValue(10);
    });

    it('Given 10 in transit / When 4 are entered and confirmed / Then only that line and quantity are received', async () => {
      h.receive.mockResolvedValue(transfer('in_transit', [line({ quantity_received: 4, quantity_in_transit: 6 })]));
      const input = await openReceive();
      fireEvent.change(input, { target: { value: '4' } });
      const buttons = screen.getAllByRole('button', { name: 'Receive' });
      fireEvent.click(buttons[buttons.length - 1]);
      await waitFor(() => expect(h.receive).toHaveBeenCalledTimes(1));
      expect(h.receive).toHaveBeenCalledWith('t1', [{ line_id: 'l1', quantity: 4 }], expect.stringMatching(/.+/));
    });

    it('Given 10 in transit / When 12 are entered / Then it is blocked with a message and nothing is sent', async () => {
      const input = await openReceive();
      fireEvent.change(input, { target: { value: '12' } });
      const buttons = screen.getAllByRole('button', { name: 'Receive' });
      fireEvent.click(buttons[buttons.length - 1]);
      expect(await screen.findByText('Cannot receive more than is in transit')).toBeInTheDocument();
      expect(h.receive).not.toHaveBeenCalled();
    });

    it('Given the dialog is open / When all quantities are 0 / Then it asks for a quantity and sends nothing', async () => {
      const input = await openReceive();
      fireEvent.change(input, { target: { value: '0' } });
      const buttons = screen.getAllByRole('button', { name: 'Receive' });
      fireEvent.click(buttons[buttons.length - 1]);
      expect(await screen.findByText('Enter a quantity to receive')).toBeInTheDocument();
      expect(h.receive).not.toHaveBeenCalled();
    });

    it('Given the server rejects the receipt / When confirmed / Then the server message is shown', async () => {
      h.receive.mockRejectedValue(new Error('Cannot receive more than is in transit: 10'));
      await openReceive();
      const buttons = screen.getAllByRole('button', { name: 'Receive' });
      fireEvent.click(buttons[buttons.length - 1]);
      expect(await screen.findByText('Cannot receive more than is in transit: 10')).toBeInTheDocument();
    });
  });

  describe('cancel', () => {
    it('Given an in-transit transfer / When Cancel transfer is chosen / Then the user is told stock returns to the source, and cancel is sent with a key', async () => {
      h.get.mockResolvedValue(transfer('in_transit'));
      h.cancel.mockResolvedValue(transfer('cancelled', [line({ quantity_in_transit: 0 })]));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel transfer' }));
      await waitFor(() => expect(h.cancel).toHaveBeenCalledWith('t1', expect.stringMatching(/.+/)));
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/returns to the source/i));
    });

    it('Given a draft / When Cancel transfer is chosen / Then the draft is cancelled', async () => {
      h.get.mockResolvedValue(transfer('draft'));
      h.cancel.mockResolvedValue(transfer('cancelled'));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel transfer' }));
      await waitFor(() => expect(h.cancel).toHaveBeenCalledTimes(1));
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/draft will be cancelled/i));
    });

    it('Given the cancel confirmation is declined / When chosen / Then nothing is cancelled', async () => {
      confirmSpy.mockReturnValue(false);
      h.get.mockResolvedValue(transfer('in_transit'));
      render(<TransferDetailPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel transfer' }));
      await new Promise((r) => setTimeout(r, 20));
      expect(h.cancel).not.toHaveBeenCalled();
    });
  });

  it('Given the transfer does not exist / When opened / Then a not-found state with a way back is shown', async () => {
    h.get.mockRejectedValue(new Error('Transfer not found'));
    render(<TransferDetailPage />);
    expect(await screen.findByText('Transfer not found')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Back to transfers'));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers');
  });

  // PageTrail renders each `to` as a real <a href>, so a bare path breaks open-in-new-tab under the Shell mount.
  const trailHrefs = () => Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');

  it('Given a loaded transfer / When the breadcrumb is read / Then every link is under /inventory/ (Pulse 905ab823)', async () => {
    h.get.mockResolvedValue(transfer('draft'));
    render(<TransferDetailPage />);
    await screen.findByRole('button', { name: 'Ship' });
    const hrefs = trailHrefs();
    expect(hrefs.length).toBeGreaterThan(0);
    hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
    expect(hrefs).toContain('/inventory/transfers');
  });

  it('Given a loaded transfer / When Back to Transfers is clicked / Then it returns to the list under /inventory (Pulse 905ab823)', async () => {
    h.get.mockResolvedValue(transfer('draft'));
    render(<TransferDetailPage />);
    await screen.findByRole('button', { name: 'Ship' });
    fireEvent.click(screen.getByRole('button', { name: 'Back to Transfers' }));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers');
  });
});
