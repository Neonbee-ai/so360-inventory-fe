/**
 * Stock count sheet — BDD specs (Pulse 192309db).
 * Counted quantity -> PATCH, variance display, loss reason on shortfall, post with confirm,
 * double post prevention, 409 handling, permissions, flag-gated owner, Comb states.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CLIENT_A, httpError, makeCount, makeLine } from '../../test/ownerStockCountKit';

const h = vi.hoisted(() => ({
  navigate: vi.fn(),
  perms: new Set<string>(),
  ownerOn: false,
  ownerNames: {} as Record<string, string>,
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock('react-router-dom', async (orig) => ({
  ...(await orig<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
  useParams: () => ({ id: 'c1' }),
}));
vi.mock('@so360/design-system', async () => {
  const ds = await import('../../test/__mocks__/design-system');
  const kit = await import('../../test/ownerStockCountKit');
  return { ...ds, DataTable: kit.EditableDataTable, toast: h.toast };
});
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

import StockCountDetailPage from './StockCountDetailPage';
import { stockCountService } from '../../services/stockCountService';

const svc = vi.mocked(stockCountService);
const renderPage = () => render(<MemoryRouter><StockCountDetailPage /></MemoryRouter>);
const countInput = (item = 'Widget') => screen.findByLabelText(`Counted quantity for ${item}`);

const SHORT = makeLine({ actual_qty: 8, variance_qty: -2, variance_value: -10 });
const draftShort = () => makeCount({ lines: [SHORT] });

describe('StockCountDetailPage', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    h.perms = new Set(['stockcounts.read', 'stockcounts.update', 'stockcounts.approve']);
    h.ownerOn = false;
    h.ownerNames = {};
    svc.get.mockResolvedValue(makeCount());
    svc.lossReasons.mockResolvedValue([
      { code: 'damaged', label: 'Damaged', is_active: true },
      { code: 'theft', label: 'Theft', is_active: true },
    ]);
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => confirmSpy.mockRestore());

  describe('Comb states', () => {
    it('Given the count is still loading / When the page renders / Then the detail page shows its loading state', () => {
      svc.get.mockReturnValue(new Promise(() => {}));
      renderPage();
      expect(document.querySelector('[data-template="detail"]')).toHaveAttribute('aria-busy', 'true');
      expect(screen.queryByTestId('count-sheet')).not.toBeInTheDocument();
    });

    it('Given the count does not exist / When the page loads / Then Stock count not found shows and Back returns to the list', async () => {
      const user = userEvent.setup();
      svc.get.mockRejectedValue(httpError(404, 'Not found'));
      renderPage();
      expect(await screen.findByText('Stock count not found')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back to stock counts' }));
      expect(h.navigate).toHaveBeenCalledWith('/inventory/stock-counts');
    });

    it('Given the server fails / When the page loads / Then the error shows with Retry that reloads the count', async () => {
      const user = userEvent.setup();
      svc.get.mockRejectedValueOnce(httpError(500, 'Server exploded')).mockResolvedValue(makeCount());
      renderPage();
      expect(await screen.findByText('Server exploded')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByTestId('count-sheet')).toBeInTheDocument();
      expect(svc.get).toHaveBeenCalledTimes(2);
    });

    it('Given the network is down / When the page loads / Then a fallback message shows instead of a crash', async () => {
      svc.get.mockRejectedValue('offline');
      renderPage();
      expect(await screen.findByText('Failed to load the stock count')).toBeInTheDocument();
    });

    it('Given a count with no lines / When the page loads / Then the sheet says there is no stock to count', async () => {
      svc.get.mockResolvedValue(makeCount({ lines: [] }));
      renderPage();
      expect(await screen.findByText('No stock to count in this warehouse.')).toBeInTheDocument();
    });
  });

  describe('count sheet', () => {
    it('Given an uncounted line / When the sheet loads / Then expected qty shows, counted and variance show a dash and the status is Draft', async () => {
      renderPage();
      const sheet = await screen.findByTestId('count-sheet');
      expect(within(sheet).getByText('Widget (W-1)')).toBeInTheDocument();
      expect(within(sheet).getByText('10')).toBeInTheDocument();
      expect(within(sheet).getAllByText('-').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('Draft')).toBeInTheDocument();
      expect(screen.getByText('Main Warehouse')).toBeInTheDocument();
    });

    it('Given counted lines short by 2 and over by 3 / When the sheet loads / Then variances show -2 and +3', async () => {
      svc.get.mockResolvedValue(makeCount({
        lines: [
          SHORT,
          makeLine({ id: 'l2', item_id: 'item-2', item_name: 'Gadget', sku: 'G-1', expected_qty: 5, actual_qty: 8, variance_qty: 3, variance_value: 15 }),
        ],
      }));
      renderPage();
      const sheet = await screen.findByTestId('count-sheet');
      expect(within(sheet).getByText('-2')).toBeInTheDocument();
      expect(within(sheet).getByText('+3')).toBeInTheDocument();
    });

    it('Given a draft with edit permission / When a counted quantity is entered / Then the line is PATCHed and the returned variance is shown', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockResolvedValue(draftShort());
      renderPage();
      const input = await countInput();
      await user.clear(input);
      await user.type(input, '8');
      await user.tab();
      await waitFor(() => expect(svc.saveLines).toHaveBeenCalledWith('c1', [
        { item_id: 'item-1', variant_id: null, actual_qty: 8, reason_code: null },
      ]));
      expect(await within(screen.getByTestId('count-sheet')).findByText('-2')).toBeInTheDocument();
    });

    it('Given a draft / When a decimal quantity with 4 places is entered / Then it is sent as a number', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockResolvedValue(makeCount());
      renderPage();
      const input = await countInput();
      await user.type(input, '2.5001');
      await user.tab();
      await waitFor(() => expect(svc.saveLines).toHaveBeenCalledWith('c1', [expect.objectContaining({ actual_qty: 2.5001 })]));
    });

    it.each(['abc', '-1', '1.23456', '1,5'])('Given a draft / When "%s" is entered as counted quantity / Then a validation message shows and nothing is saved', async (raw) => {
      const user = userEvent.setup();
      renderPage();
      const input = await countInput();
      await user.type(input, raw);
      await user.tab();
      expect(await screen.findByText('Counted quantity must be a number, zero or more, with up to 4 decimals.')).toBeInTheDocument();
      expect(svc.saveLines).not.toHaveBeenCalled();
    });

    it('Given a draft / When zero is counted / Then zero is saved as a valid count', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockResolvedValue(makeCount());
      renderPage();
      const input = await countInput();
      await user.type(input, '0');
      await user.tab();
      await waitFor(() => expect(svc.saveLines).toHaveBeenCalledWith('c1', [expect.objectContaining({ actual_qty: 0 })]));
    });

    it('Given the save fails / When a quantity is entered / Then the error message shows', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockRejectedValue(httpError(400, 'Line rejected'));
      renderPage();
      const input = await countInput();
      await user.type(input, '4');
      await user.tab();
      expect(await screen.findByText('Line rejected')).toBeInTheDocument();
    });

    it('Given the network drops while saving / When a quantity is entered / Then a fallback message shows', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockRejectedValue('offline');
      renderPage();
      const input = await countInput();
      await user.type(input, '4');
      await user.tab();
      expect(await screen.findByText('Could not save the counted quantity')).toBeInTheDocument();
    });

    it('Given the count was posted elsewhere / When a quantity is saved and the API answers 409 / Then a toast shows and the count reloads as posted', async () => {
      const user = userEvent.setup();
      svc.saveLines.mockRejectedValue(httpError(409, 'Already posted'));
      svc.get.mockResolvedValueOnce(makeCount()).mockResolvedValue(makeCount({ status: 'posted', posted_at: '2026-12-02T10:00:00Z', lines: [SHORT] }));
      renderPage();
      const input = await countInput();
      await user.type(input, '8');
      await user.tab();
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('This count was already posted.'));
      await waitFor(() => expect(svc.get).toHaveBeenCalledTimes(2));
      expect(await screen.findByText('Posted')).toBeInTheDocument();
      expect(screen.queryByLabelText('Counted quantity for Widget')).not.toBeInTheDocument();
    });
  });

  describe('loss reason on shortfall', () => {
    it('Given a shortfall line / When the sheet loads / Then a loss reason selector is offered with the active reasons', async () => {
      svc.get.mockResolvedValue(draftShort());
      renderPage();
      const select = await screen.findByLabelText('Loss reason for Widget');
      expect(within(select).getByRole('option', { name: 'Damaged' })).toBeInTheDocument();
      expect(within(select).getByRole('option', { name: 'Theft' })).toBeInTheDocument();
    });

    it('Given an overage line / When the sheet loads / Then no loss reason selector is offered', async () => {
      svc.get.mockResolvedValue(makeCount({ lines: [makeLine({ actual_qty: 12, variance_qty: 2, variance_value: 10 })] }));
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.queryByLabelText('Loss reason for Widget')).not.toBeInTheDocument();
    });

    it('Given a shortfall line / When a loss reason is chosen / Then the line is PATCHed with that reason and the counted quantity', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(draftShort());
      svc.saveLines.mockResolvedValue(makeCount({ lines: [{ ...SHORT, reason_code: 'damaged' }] }));
      renderPage();
      await user.selectOptions(await screen.findByLabelText('Loss reason for Widget'), 'damaged');
      await waitFor(() => expect(svc.saveLines).toHaveBeenCalledWith('c1', [
        { item_id: 'item-1', variant_id: null, actual_qty: 8, reason_code: 'damaged' },
      ]));
    });

    it('Given a shortfall without a reason / When Post count is pressed / Then it asks for a reason, shows how many are missing and posts nothing', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(draftShort());
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      expect(await screen.findByText('Choose a loss reason for every shortfall before posting (1 missing).')).toBeInTheDocument();
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(svc.post).not.toHaveBeenCalled();
    });
  });

  describe('posting', () => {
    const postedCount = () => makeCount({ status: 'posted', posted_at: '2026-12-02T10:00:00Z', lines: [{ ...SHORT, reason_code: 'damaged', movement_id: 'm1' }] });
    const reasoned = () => makeCount({ lines: [{ ...SHORT, reason_code: 'damaged' }] });

    it('Given a draft with a reason on every shortfall / When Post count is confirmed / Then the post route is called once, success toast shows and the count becomes Posted', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(reasoned());
      svc.post.mockResolvedValue(postedCount());
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      await waitFor(() => expect(svc.post).toHaveBeenCalledTimes(1));
      expect(svc.post).toHaveBeenCalledWith('c1');
      expect(h.toast.success).toHaveBeenCalledWith('Stock count posted.');
      expect(await screen.findByText('Posted')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Post count' })).not.toBeInTheDocument();
    });

    it('Given the confirmation is declined / When Post count is pressed / Then nothing is posted', async () => {
      const user = userEvent.setup();
      confirmSpy.mockReturnValue(false);
      svc.get.mockResolvedValue(reasoned());
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
      expect(svc.post).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Post count' })).toBeInTheDocument();
    });

    it('Given an uncounted line remains / When Post count is pressed / Then the confirmation warns that it will be skipped', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(makeCount({ lines: [{ ...SHORT, reason_code: 'damaged' }, makeLine({ id: 'l2', item_id: 'item-2', item_name: 'Gadget' })] }));
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('1 line without a counted quantity will be skipped')));
    });

    it('Given a post is already in flight / When Post count is double-clicked / Then only one post request is sent', async () => {
      const user = userEvent.setup();
      let resolvePost: (c: unknown) => void = () => {};
      svc.get.mockResolvedValue(reasoned());
      svc.post.mockReturnValue(new Promise((r) => { resolvePost = r; }) as never);
      renderPage();
      await user.dblClick(await screen.findByRole('button', { name: 'Post count' }));
      await waitFor(() => expect(svc.post).toHaveBeenCalled());
      fireEvent.click(screen.getByRole('button', { name: 'Post count' }));
      resolvePost(postedCount());
      await screen.findByText('Posted');
      expect(svc.post).toHaveBeenCalledTimes(1);
    });

    it('Given the count is already posted / When the sheet loads / Then there is no Post button, no editable quantities and no reason selectors', async () => {
      svc.get.mockResolvedValue(postedCount());
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.queryByRole('button', { name: 'Post count' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Counted quantity for Widget')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Loss reason for Widget')).not.toBeInTheDocument();
      expect(screen.getByText('Posted')).toBeInTheDocument();
    });

    it('Given another user posted it first / When Post count answers 409 / Then a toast shows and the count reloads as posted', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValueOnce(reasoned()).mockResolvedValue(postedCount());
      svc.post.mockRejectedValue(httpError(409, 'Already posted'));
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('This count was already posted.'));
      await waitFor(() => expect(svc.get).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Post count' })).not.toBeInTheDocument());
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it('Given the server errors on post / When Post count is confirmed / Then the message shows and the count stays a draft that can be retried', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(reasoned());
      svc.post.mockRejectedValue(httpError(500, 'Posting failed upstream'));
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      expect(await screen.findByText('Posting failed upstream')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Post count' })).toBeEnabled();
    });

    it('Given the network drops on post / When Post count is confirmed / Then a fallback message shows', async () => {
      const user = userEvent.setup();
      svc.get.mockResolvedValue(reasoned());
      svc.post.mockRejectedValue('offline');
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Post count' }));
      expect(await screen.findByText('Failed to post the stock count')).toBeInTheDocument();
    });
  });

  describe('permissions', () => {
    it('Given the user lacks stockcounts.approve / When the draft loads / Then there is no Post count button', async () => {
      h.perms = new Set(['stockcounts.read', 'stockcounts.update']);
      renderPage();
      await countInput();
      expect(screen.queryByRole('button', { name: 'Post count' })).not.toBeInTheDocument();
    });

    it('Given the user lacks stockcounts.update / When the draft loads / Then quantities are read-only and loss reasons are plain text', async () => {
      h.perms = new Set(['stockcounts.read', 'stockcounts.approve']);
      svc.get.mockResolvedValue(makeCount({ lines: [{ ...SHORT, reason_code: 'damaged' }] }));
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.queryByLabelText('Counted quantity for Widget')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Loss reason for Widget')).not.toBeInTheDocument();
      expect(await screen.findByText('Damaged')).toBeInTheDocument();
    });
  });

  describe('owner (submodule:inventory:client_owned_stock)', () => {
    it('Given the flag is off / When the count loads / Then no Stock owner detail is shown', async () => {
      svc.get.mockResolvedValue(makeCount({ owner_customer_id: CLIENT_A.id }));
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.queryByText('Stock owner')).not.toBeInTheDocument();
    });

    it('Given the flag is on and a client owns the count / When it loads / Then the client name is shown as Stock owner', async () => {
      h.ownerOn = true;
      h.ownerNames = { [CLIENT_A.id]: CLIENT_A.name };
      svc.get.mockResolvedValue(makeCount({ owner_customer_id: CLIENT_A.id }));
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.getByText('Stock owner')).toBeInTheDocument();
      expect(screen.getByText(CLIENT_A.name)).toBeInTheDocument();
    });

    it('Given the flag is on and the count has no owner / When it loads / Then Stock owner reads Own stock', async () => {
      h.ownerOn = true;
      renderPage();
      await screen.findByTestId('count-sheet');
      expect(screen.getByText('Own stock')).toBeInTheDocument();
    });
  });

  describe('Inventory mount navigation (Pulse 905ab823)', () => {
    it('Given a loaded count / When the breadcrumb is read / Then every link is under /inventory/', async () => {
      renderPage();
      await screen.findByTestId('count-sheet');
      const hrefs = Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');
      expect(hrefs.length).toBeGreaterThan(0);
      hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
      expect(hrefs).toContain('/inventory/stock-counts');
    });

    it('Given a loaded count / When Back to Stock counts is clicked / Then it returns to the list under /inventory', async () => {
      renderPage();
      await screen.findByTestId('count-sheet');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Stock counts' }));
      expect(h.navigate).toHaveBeenCalledWith('/inventory/stock-counts');
    });
  });
});
