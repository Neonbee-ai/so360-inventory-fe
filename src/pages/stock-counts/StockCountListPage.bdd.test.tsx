/**
 * Stock count list + create drawer — BDD specs (Pulse 192309db, client-owned owner column 99a2fc42).
 * KPI strip, status tabs, Comb states (loading / empty / error + retry), owner column and field behind
 * submodule:inventory:client_owned_stock, create drawer posting to the stock-count service.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CLIENT_A, httpError, makeCount } from '../../test/ownerStockCountKit';

const h = vi.hoisted(() => ({
  navigate: vi.fn(),
  perms: new Set<string>(),
  ownerOn: false,
  ownerNames: {} as Record<string, string>,
}));

vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => h.navigate }));
vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    effectiveFlagsLoaded: true,
    isFeatureEnabled: (k: string) => k === 'submodule:inventory:client_owned_stock' && h.ownerOn,
  }),
}));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ can: (c: string) => h.perms.has(c), isLoading: false }) }));
vi.mock('../../hooks/useOwnerNames', () => ({ useOwnerNames: () => h.ownerNames }));
vi.mock('../../utils/formatters', async () => {
  const kit = await import('../../test/ownerStockCountKit');
  return { useInventoryFormatters: () => kit.formattersStub };
});
vi.mock('./useWarehouseNames', () => ({
  useWarehouses: () => ({ warehouses: [{ id: 'w1', name: 'Main Warehouse' }], names: { w1: 'Main Warehouse' } }),
}));
vi.mock('../../services/stockCountService', () => ({
  stockCountService: { list: vi.fn(), create: vi.fn(), get: vi.fn(), saveLines: vi.fn(), post: vi.fn(), lossReasons: vi.fn() },
}));
vi.mock('../../services/inventoryService', () => ({
  inventoryService: { searchOwnerPartners: vi.fn(), getOwnerPartner: vi.fn() },
}));

import StockCountListPage from './StockCountListPage';
import { stockCountService } from '../../services/stockCountService';
import { inventoryService } from '../../services/inventoryService';

const svc = vi.mocked(stockCountService);
const inv = vi.mocked(inventoryService);

const nowIso = new Date().toISOString();
const COUNTS = [
  makeCount({ id: 'c1', status: 'draft', count_date: '2026-12-01', notes: 'Cycle A' }),
  makeCount({ id: 'c2', status: 'draft', count_date: '2026-12-02', notes: 'Cycle B' }),
  makeCount({ id: 'c3', status: 'posted', count_date: '2025-01-05', posted_at: nowIso, notes: 'Posted now' }),
  makeCount({ id: 'c4', status: 'posted', count_date: '2025-02-05', posted_at: '2025-02-06T10:00:00Z', notes: 'Posted long ago' }),
];

const renderPage = () => render(<MemoryRouter><StockCountListPage /></MemoryRouter>);
const kpi = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe('StockCountListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.perms = new Set(['stockcounts.read', 'stockcounts.create']);
    h.ownerOn = false;
    h.ownerNames = {};
    svc.list.mockResolvedValue(COUNTS);
    inv.searchOwnerPartners.mockResolvedValue([CLIENT_A]);
  });

  it('Given the counts request is pending / When the page renders / Then the list shows its loading state', () => {
    svc.list.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(document.querySelector('[data-template="list"]')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('stock-count-table')).not.toBeInTheDocument();
  });

  it('Given counts exist / When the page loads / Then every count is a row in the table', async () => {
    renderPage();
    const table = await screen.findByTestId('stock-count-table');
    expect(within(table).getByText('Cycle A')).toBeInTheDocument();
    expect(within(table).getByText('Cycle B')).toBeInTheDocument();
    expect(within(table).getByText('Posted now')).toBeInTheDocument();
    expect(within(table).getByText('Posted long ago')).toBeInTheDocument();
  });

  it('Given 2 drafts, 1 posted this month and 1 posted earlier / When the page loads / Then the KPI strip shows 2, 1 and 4', async () => {
    renderPage();
    await screen.findByTestId('stock-count-table');
    expect(within(kpi('Draft counts')).getByText('2')).toBeInTheDocument();
    expect(within(kpi('Posted this month')).getByText('1')).toBeInTheDocument();
    expect(within(kpi('Total counts')).getByText('4')).toBeInTheDocument();
  });

  it('Given the list is loaded / When the Draft tab is chosen / Then only draft counts remain and KPIs still cover all counts', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('stock-count-table');
    await user.click(screen.getByRole('tab', { name: 'Draft' }));
    const table = screen.getByTestId('stock-count-table');
    expect(within(table).getByText('Cycle A')).toBeInTheDocument();
    expect(within(table).queryByText('Posted now')).not.toBeInTheDocument();
    expect(within(kpi('Total counts')).getByText('4')).toBeInTheDocument();
  });

  it('Given the list is loaded / When the Posted tab is chosen / Then only posted counts remain', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('stock-count-table');
    await user.click(screen.getByRole('tab', { name: 'Posted' }));
    const table = screen.getByTestId('stock-count-table');
    expect(within(table).getByText('Posted now')).toBeInTheDocument();
    expect(within(table).queryByText('Cycle A')).not.toBeInTheDocument();
  });

  it('Given the Draft tab is active / When All is chosen / Then every count is listed again', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('stock-count-table');
    await user.click(screen.getByRole('tab', { name: 'Draft' }));
    await user.click(screen.getByRole('tab', { name: 'All' }));
    expect(within(screen.getByTestId('stock-count-table')).getByText('Posted now')).toBeInTheDocument();
  });

  it('Given no counts exist / When the page loads / Then the empty state invites starting a count', async () => {
    svc.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('No stock counts yet.')).toBeInTheDocument();
    expect(screen.queryByTestId('stock-count-table')).not.toBeInTheDocument();
  });

  it('Given the request fails / When the page loads / Then the error is shown with Retry, and Retry reloads the counts', async () => {
    const user = userEvent.setup();
    svc.list.mockRejectedValueOnce(httpError(500, 'Boom from server')).mockResolvedValue(COUNTS);
    renderPage();
    expect(await screen.findByText('Boom from server')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('stock-count-table')).toBeInTheDocument();
    expect(svc.list).toHaveBeenCalledTimes(2);
  });

  it('Given the network is down / When the page loads / Then a fallback error message is shown instead of a crash', async () => {
    svc.list.mockRejectedValue('network down');
    renderPage();
    expect(await screen.findByText('Failed to load stock counts')).toBeInTheDocument();
  });

  it('Given a count row / When it is clicked / Then the count sheet for that id opens', async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByTestId('stock-count-table');
    await user.click(within(table).getByText('Cycle B'));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/stock-counts/c2');
  });

  it('Given the user lacks stockcounts.create / When the page renders / Then there is no New count button', async () => {
    h.perms = new Set(['stockcounts.read']);
    renderPage();
    await screen.findByTestId('stock-count-table');
    expect(screen.queryByRole('button', { name: /New count/ })).not.toBeInTheDocument();
  });

  describe('owner column (submodule:inventory:client_owned_stock)', () => {
    const owned = [
      makeCount({ id: 'c1', owner_customer_id: CLIENT_A.id, notes: 'Client count' }),
      makeCount({ id: 'c2', owner_customer_id: null, notes: 'Own count' }),
    ];

    it('Given the flag is off / When counts render / Then there is no Owner column', async () => {
      svc.list.mockResolvedValue(owned);
      renderPage();
      await screen.findByTestId('stock-count-table');
      expect(screen.queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument();
      expect(screen.queryByText('Own stock')).not.toBeInTheDocument();
    });

    it('Given the flag is on / When counts render / Then each row names its owner, own stock when none is set', async () => {
      h.ownerOn = true;
      h.ownerNames = { [CLIENT_A.id]: CLIENT_A.name };
      svc.list.mockResolvedValue(owned);
      renderPage();
      const table = await screen.findByTestId('stock-count-table');
      expect(within(table).getByRole('columnheader', { name: 'Owner' })).toBeInTheDocument();
      expect(within(table).getByText(CLIENT_A.name)).toBeInTheDocument();
      expect(within(table).getByText('Own stock')).toBeInTheDocument();
    });
  });

  describe('create drawer', () => {
    const openDrawer = async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByTestId('stock-count-table');
      await user.click(screen.getByRole('button', { name: /New count/ }));
      return user;
    };

    it('Given the user may create counts / When New count is clicked / Then the New stock count drawer opens', async () => {
      await openDrawer();
      expect(screen.getByRole('dialog', { name: 'New stock count' })).toBeInTheDocument();
    });

    it('Given the drawer is open without a warehouse / When Start count is pressed / Then it asks for a warehouse and creates nothing', async () => {
      const user = await openDrawer();
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      expect(await screen.findByText('Choose the warehouse to count')).toBeInTheDocument();
      expect(svc.create).not.toHaveBeenCalled();
    });

    it('Given a warehouse and a note / When Start count is pressed / Then the count is created and its sheet opens', async () => {
      svc.create.mockResolvedValue(makeCount({ id: 'new-1' }));
      const user = await openDrawer();
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      await user.type(screen.getByLabelText('Notes'), '  Aisle 4  ');
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      await waitFor(() => expect(svc.create).toHaveBeenCalledWith({ warehouse_id: 'w1', notes: 'Aisle 4' }));
      expect(h.navigate).toHaveBeenCalledWith('/inventory/stock-counts/new-1');
    });

    it('Given the flag is off / When the drawer opens / Then there is no Stock owner field and no owner is sent', async () => {
      svc.create.mockResolvedValue(makeCount({ id: 'new-1' }));
      const user = await openDrawer();
      expect(screen.queryByLabelText('Stock owner')).not.toBeInTheDocument();
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      await waitFor(() => expect(svc.create).toHaveBeenCalled());
      expect(svc.create.mock.calls[0][0]).not.toHaveProperty('owner_customer_id');
    });

    it('Given the flag is on and a client is picked / When Start count is pressed / Then owner_customer_id is sent with the create', async () => {
      h.ownerOn = true;
      svc.create.mockResolvedValue(makeCount({ id: 'new-2' }));
      const user = await openDrawer();
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      await user.click(screen.getByLabelText('Stock owner'));
      await user.click(await screen.findByRole('button', { name: new RegExp(CLIENT_A.name) }));
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      await waitFor(() => expect(svc.create).toHaveBeenCalledWith(expect.objectContaining({ warehouse_id: 'w1', owner_customer_id: CLIENT_A.id })));
    });

    it('Given the server rejects the create / When Start count is pressed / Then the error is shown and the drawer stays open', async () => {
      svc.create.mockRejectedValue(httpError(403, 'Not allowed to count here'));
      const user = await openDrawer();
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      expect(await screen.findByText('Not allowed to count here')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'New stock count' })).toBeInTheDocument();
      expect(h.navigate).not.toHaveBeenCalled();
    });

    it('Given the network drops during create / When Start count is pressed / Then a fallback message shows', async () => {
      svc.create.mockRejectedValue('offline');
      const user = await openDrawer();
      await user.selectOptions(screen.getByLabelText('Warehouse'), 'w1');
      await user.click(screen.getByRole('button', { name: 'Start count' }));
      expect(await screen.findByText('Failed to start the count')).toBeInTheDocument();
    });

    it('Given the drawer is open / When Cancel is pressed / Then the drawer closes without creating', async () => {
      const user = await openDrawer();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog', { name: 'New stock count' })).not.toBeInTheDocument();
      expect(svc.create).not.toHaveBeenCalled();
    });
  });
});
