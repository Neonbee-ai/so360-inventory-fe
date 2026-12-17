/**
 * Stock transactions owner column / filter / form field — BDD specs (Pulse 99a2fc42).
 * Owner appears only when submodule:inventory:client_owned_stock is on; a recorded receipt carries
 * owner_customer_id for client stock and omits it for own stock.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CLIENT_A } from '../test/ownerStockCountKit';

const h = vi.hoisted(() => ({ ownerOn: false }));

vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    effectiveFlagsLoaded: true,
    permissionsLoaded: true,
    hasPermission: () => true,
    hasAnyPermission: () => true,
    isFeatureEnabled: (k: string) => k === 'submodule:inventory:client_owned_stock' && h.ownerOn,
  }),
  useActivity: () => ({ recordActivity: async () => {} }),
  useVocabulary: () => ({ t: (_k: string, d: string) => d }),
}));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ can: () => true, isLoading: false, user: { id: 'u1' } }) }));
vi.mock('../utils/formatters', async () => {
  const kit = await import('../test/ownerStockCountKit');
  return { useInventoryFormatters: () => kit.formattersStub };
});
vi.mock('../services/inventoryService', () => {
  const fn = () => vi.fn().mockResolvedValue(undefined);
  return {
    inventoryService: {
      getMovements: vi.fn(), getItems: vi.fn(), getLocations: vi.fn(), getOrgDefaultLogic: fn(),
      searchProjects: vi.fn().mockResolvedValue([]), searchWorkOrders: vi.fn().mockResolvedValue([]),
      createAdjustment: vi.fn(), createTransfer: vi.fn(), searchOwnerPartners: vi.fn(), getOwnerPartner: vi.fn(),
      getStockAvailability: vi.fn().mockResolvedValue({ available: 0 }), getStockBalance: vi.fn().mockResolvedValue(null), getItemStock: vi.fn().mockResolvedValue(null),
    },
  };
});

import StockMovementRegisterPage from './StockMovementRegisterPage';
import { inventoryService } from '../services/inventoryService';

const inv = vi.mocked(inventoryService);
const ITEM = { id: 'item-1', name: 'Widget', sku: 'W-1', units: { abbreviation: 'PCS' } };
const movement = (id: string, owner: string | null) => ({
  id, item_id: 'item-1', warehouse_id: 'w1', type: 'inbound', movement_type: 'stock_in', quantity: 5,
  created_at: '2026-12-01T10:00:00Z', items: ITEM, warehouses: { id: 'w1', name: 'Main' },
  reference_number: `REF-${id}`, owner_customer_id: owner,
});
const renderPage = () => render(<MemoryRouter><StockMovementRegisterPage /></MemoryRouter>);

describe('StockMovementRegisterPage owner support', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.ownerOn = false;
    inv.getMovements.mockResolvedValue({ data: [movement('m1', null), movement('m2', CLIENT_A.id)], total: 2 } as never);
    inv.getItems.mockResolvedValue({ data: [ITEM] } as never);
    inv.getLocations.mockResolvedValue([{ id: 'w1', name: 'Main' }] as never);
    inv.createAdjustment.mockResolvedValue({} as never);
    inv.searchOwnerPartners.mockResolvedValue([CLIENT_A]);
    inv.getOwnerPartner.mockImplementation(async (id: string) => (id === CLIENT_A.id ? CLIENT_A : null));
  });

  it('Given the flag is off / When the register loads / Then no Owner column and no owner filter exist and no owner is queried', async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole('table');
    expect(within(table).queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument();
    await user.click(screen.getByTestId('filters-button'));
    expect(screen.queryByTestId('filter-owner')).not.toBeInTheDocument();
    expect(inv.getMovements.mock.calls.every(([p]) => !(p as Record<string, unknown>).owner)).toBe(true);
  });

  it('Given the flag is on / When the register loads / Then each movement shows its owner, Own stock when none', async () => {
    h.ownerOn = true;
    renderPage();
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Owner' })).toBeInTheDocument();
    expect(await within(table).findByText(CLIENT_A.name)).toBeInTheDocument();
    expect(within(table).getByText('Own stock')).toBeInTheDocument();
  });

  it('Given the flag is on / When the Owner filter is set to a client / Then movements are requested with owner=<uuid>', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    renderPage();
    await screen.findByRole('table');
    await user.click(screen.getByTestId('filters-button'));
    const drawer = screen.getByTestId('filters-drawer');
    await user.click(within(drawer).getByPlaceholderText('Search clients'));
    await user.click(await within(drawer).findByRole('button', { name: new RegExp(CLIENT_A.name) }));
    await waitFor(() => expect(inv.getMovements).toHaveBeenLastCalledWith(expect.objectContaining({ owner: CLIENT_A.id })));
  });

  describe('recording a receipt', () => {
    const fillReceipt = async (user: ReturnType<typeof userEvent.setup>) => {
      await screen.findByRole('table');
      await user.click(screen.getByRole('button', { name: /New Transaction/ }));
      await user.click(screen.getByLabelText('Search items'));
      await user.click(await screen.findByRole('button', { name: /Widget/ }));
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      const reason = screen.getByLabelText('Reason');
      const first = within(reason).getAllByRole('option').find((o) => (o as HTMLOptionElement).value);
      await user.selectOptions(reason, (first as HTMLOptionElement).value);
      await user.type(screen.getByLabelText('Quantity'), '5');
    };

    it('Given the flag is off / When a receipt is recorded / Then the form has no Stock owner field and owner_customer_id is not sent', async () => {
      const user = userEvent.setup();
      renderPage();
      await fillReceipt(user);
      expect(screen.queryByLabelText('Stock owner')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Record Transaction' }));
      await waitFor(() => expect(inv.createAdjustment).toHaveBeenCalled());
      expect(inv.createAdjustment.mock.calls[0][0]).not.toHaveProperty('owner_customer_id');
    });

    it('Given the flag is on and a client is picked / When a receipt is recorded / Then owner_customer_id is sent with the client id', async () => {
      const user = userEvent.setup();
      h.ownerOn = true;
      renderPage();
      await fillReceipt(user);
      await user.click(screen.getByLabelText('Stock owner'));
      await user.click(await screen.findByRole('button', { name: new RegExp(`${CLIENT_A.name} -`) }));
      await user.click(screen.getByRole('button', { name: 'Record Transaction' }));
      await waitFor(() => expect(inv.createAdjustment).toHaveBeenCalledWith(expect.objectContaining({ owner_customer_id: CLIENT_A.id, item_id: 'item-1', warehouse_id: 'w1' })));
    });

    it('Given the flag is on and Own stock is picked / When a receipt is recorded / Then no owner_customer_id is sent so the tenant stays the owner', async () => {
      const user = userEvent.setup();
      h.ownerOn = true;
      renderPage();
      await fillReceipt(user);
      await user.click(screen.getByLabelText('Stock owner'));
      await user.click(await screen.findByRole('button', { name: /Own stock/ }));
      await user.click(screen.getByRole('button', { name: 'Record Transaction' }));
      await waitFor(() => expect(inv.createAdjustment).toHaveBeenCalled());
      expect(inv.createAdjustment.mock.calls[0][0]).not.toHaveProperty('owner_customer_id');
    });

    it('Given the server rejects the receipt / When it is recorded with a client owner / Then the error shows and the form stays open', async () => {
      const user = userEvent.setup();
      h.ownerOn = true;
      inv.createAdjustment.mockRejectedValue(new Error('Owner has no stock here') as never);
      renderPage();
      await fillReceipt(user);
      await user.click(screen.getByLabelText('Stock owner'));
      await user.click(await screen.findByRole('button', { name: new RegExp(`${CLIENT_A.name} -`) }));
      await user.click(screen.getByRole('button', { name: 'Record Transaction' }));
      expect(await screen.findByText('Owner has no stock here')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Record Stock Transaction' })).toBeInTheDocument();
    });
  });
});
