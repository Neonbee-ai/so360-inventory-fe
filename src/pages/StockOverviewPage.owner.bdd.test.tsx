/**
 * Stock overview owner filter + column — BDD specs (Pulse 99a2fc42).
 * `owner=own|<partner uuid>` is a server-side param; the column and filter exist only when
 * submodule:inventory:client_owned_stock is on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CLIENT_A, CLIENT_B } from '../test/ownerStockCountKit';

const h = vi.hoisted(() => ({ ownerOn: false }));

vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    effectiveFlagsLoaded: true,
    permissionsLoaded: true,
    hasPermission: () => true,
    isFeatureEnabled: (k: string) => k === 'submodule:inventory:client_owned_stock' && h.ownerOn,
  }),
}));
vi.mock('../utils/formatters', async () => {
  const kit = await import('../test/ownerStockCountKit');
  return { useInventoryFormatters: () => kit.formattersStub };
});
vi.mock('../services/inventoryService', () => ({
  inventoryService: {
    getStockOverview: vi.fn(),
    getGLInventoryValuation: vi.fn(),
    searchOwnerPartners: vi.fn(),
    getOwnerPartner: vi.fn(),
  },
}));

import StockOverviewPage from './StockOverviewPage';
import { inventoryService } from '../services/inventoryService';

const inv = vi.mocked(inventoryService);

const row = (id: string, name: string, owner: string | null, qty = 5) => ({
  id, item_id: `i-${id}`, warehouse_id: 'w1', quantity: qty, valuation: qty * 2, last_updated_at: '2026-12-01T00:00:00Z',
  owner_customer_id: owner,
  items: { id: `i-${id}`, name, sku: `SKU-${id}`, units: { abbreviation: 'PCS' } },
  warehouses: { id: 'w1', name: 'Main Warehouse' },
});
const OWN_ROW = row('r1', 'Own Widget', null);
const A_ROW = row('r2', 'Acme Gadget', CLIENT_A.id);
const B_ROW = row('r3', 'Beta Gizmo', CLIENT_B.id);

const ownerOfCall = (i: number) => (inv.getStockOverview.mock.calls[i][0] as { owner?: string } | undefined)?.owner;
const lastOwnerParam = () => ownerOfCall(inv.getStockOverview.mock.calls.length - 1);
const renderPage = () => render(<MemoryRouter><StockOverviewPage /></MemoryRouter>);

const chooseOwner = async (user: ReturnType<typeof userEvent.setup>, optionName: RegExp) => {
  await user.click(screen.getByTestId('filters-button'));
  const drawer = screen.getByTestId('filters-drawer');
  await user.click(within(drawer).getByPlaceholderText('Search clients'));
  await user.click(await within(drawer).findByRole('button', { name: optionName }));
};

describe('StockOverviewPage owner filter and column', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.ownerOn = false;
    inv.getGLInventoryValuation.mockResolvedValue(null as never);
    inv.searchOwnerPartners.mockResolvedValue([CLIENT_A, CLIENT_B]);
    inv.getOwnerPartner.mockImplementation(async (id: string) => [CLIENT_A, CLIENT_B].find((c) => c.id === id) ?? null);
    inv.getStockOverview.mockImplementation((async (p?: { owner?: string }) => {
      const all = [OWN_ROW, A_ROW, B_ROW];
      if (!p?.owner) return all;
      if (p.owner === 'own') return all.filter((r) => !r.owner_customer_id);
      return all.filter((r) => r.owner_customer_id === p.owner);
    }) as never);
  });

  it('Given the flag is off / When the page loads / Then no Owner column, no owner filter and no owner param is requested', async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole('table');
    expect(within(table).queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument();
    await user.click(screen.getByTestId('filters-button'));
    expect(screen.queryByTestId('filter-owner')).not.toBeInTheDocument();
    expect(inv.getStockOverview.mock.calls.every(([p]) => !(p as { owner?: string } | undefined)?.owner)).toBe(true);
    expect(inv.searchOwnerPartners).not.toHaveBeenCalled();
  });

  it('Given the flag is off / When the page loads / Then stock of every owner row is listed unchanged', async () => {
    renderPage();
    expect(await screen.findByText('Own Widget')).toBeInTheDocument();
    expect(screen.getByText('Acme Gadget')).toBeInTheDocument();
    expect(screen.getByText('Beta Gizmo')).toBeInTheDocument();
  });

  it('Given the flag is on / When the page loads / Then the Owner column names Own stock or the client for each row', async () => {
    h.ownerOn = true;
    renderPage();
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Owner' })).toBeInTheDocument();
    expect(await within(table).findByText(CLIENT_A.name)).toBeInTheDocument();
    expect(within(table).getByText(CLIENT_B.name)).toBeInTheDocument();
    expect(within(table).getByText('Own stock')).toBeInTheDocument();
  });

  it('Given the flag is on / When the page first loads / Then no owner param is sent so every owner shows', async () => {
    h.ownerOn = true;
    renderPage();
    await screen.findByText('Own Widget');
    expect(lastOwnerParam()).toBeUndefined();
  });

  it('Given the flag is on / When the Owner filter is set to a client / Then the request carries owner=<uuid> and only that client rows remain', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    renderPage();
    await screen.findByText('Own Widget');
    await chooseOwner(user, new RegExp(CLIENT_A.name));
    await waitFor(() => expect(lastOwnerParam()).toBe(CLIENT_A.id));
    await waitFor(() => expect(screen.queryByText('Own Widget')).not.toBeInTheDocument());
    expect(screen.getByText('Acme Gadget')).toBeInTheDocument();
    expect(screen.queryByText('Beta Gizmo')).not.toBeInTheDocument();
  });

  it('Given the flag is on / When the Owner filter is set to Own stock / Then the request carries owner=own and client rows disappear', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    renderPage();
    await screen.findByText('Own Widget');
    await chooseOwner(user, /Own stock/);
    await waitFor(() => expect(lastOwnerParam()).toBe('own'));
    await waitFor(() => expect(screen.queryByText('Acme Gadget')).not.toBeInTheDocument());
    expect(screen.getByText('Own Widget')).toBeInTheDocument();
  });

  it('Given an owner filter is active / When its chip is removed / Then the owner param is dropped and every row returns', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    renderPage();
    await screen.findByText('Own Widget');
    await chooseOwner(user, new RegExp(CLIENT_A.name));
    await waitFor(() => expect(lastOwnerParam()).toBe(CLIENT_A.id));
    await user.click(await screen.findByRole('button', { name: 'Remove Owner filter' }));
    await waitFor(() => expect(lastOwnerParam()).toBeUndefined());
    expect(await screen.findByText('Beta Gizmo')).toBeInTheDocument();
  });

  it('Given a client with no stock / When it is chosen as owner / Then the empty state shows instead of a table', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    inv.searchOwnerPartners.mockResolvedValue([{ id: 'cust-empty', name: 'Empty Co', email: null }]);
    renderPage();
    await screen.findByText('Own Widget');
    await chooseOwner(user, /Empty Co/);
    expect(await screen.findByText(/No stock balances found/)).toBeInTheDocument();
  });

  it('Given the stock request fails / When the page loads / Then the load error is shown', async () => {
    h.ownerOn = true;
    inv.getStockOverview.mockRejectedValue(new Error('down') as never);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    expect(await screen.findByText('Failed to load stock data. Please try again.')).toBeInTheDocument();
  });

  it('Given the owner partner lookup fails / When rows carry a client owner / Then the column falls back to a neutral Client label', async () => {
    h.ownerOn = true;
    inv.getOwnerPartner.mockRejectedValue(new Error('core down') as never);
    renderPage();
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getAllByText('Client').length).toBeGreaterThan(0));
  });

  it('Given the stock request is pending / When the page renders / Then the list shows its loading state', () => {
    h.ownerOn = true;
    inv.getStockOverview.mockReturnValue(new Promise(() => {}) as never);
    renderPage();
    expect(document.querySelector('[data-template="list"]')).toHaveAttribute('aria-busy', 'true');
  });
});
