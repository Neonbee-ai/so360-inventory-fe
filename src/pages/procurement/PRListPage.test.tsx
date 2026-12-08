import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { toast } from '@so360/design-system';

const mockUseShellBridgePR = vi.fn();
vi.mock('@so360/shell-context', () => ({
  useActivity: () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }),
  useShellBridge: (...args: any[]) => mockUseShellBridgePR(...args),
}));

const mockGetPRs = vi.fn();
const mockCreatePR = vi.fn();
const mockDeletePR = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../../services/procurementService', () => ({
  procurementService: {
    getPRs: (...args: any[]) => mockGetPRs(...args),
    createPR: (...args: any[]) => mockCreatePR(...args),
    deletePR: (...args: any[]) => mockDeletePR(...args),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../components/ItemSearchSelector', () => ({
  __esModule: true,
  default: ({ onSelect }: any) => (
    <div data-testid="item-search">
      <button onClick={() => onSelect({ id: 'item-1', name: 'Widget', sku: 'W-001', price: 100 })}>
        Select Item
      </button>
    </div>
  ),
}));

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

import PRListPage from './PRListPage';
import { inventoryService } from '../../services/inventoryService';

const makePR = (overrides: any = {}) => ({
  id: 'pr-1',
  status: 'draft',
  description: 'Office supplies',
  required_date: '2025-06-01',
  created_at: '2025-01-10T00:00:00Z',
  requester: { full_name: 'John Doe' },
  pr_lines: [{ id: 'pl-1', description: 'Paper', quantity: 5, estimated_unit_price: 20 }],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGetPRs.mockResolvedValue([]);
  mockCreatePR.mockResolvedValue({ id: 'pr-new' });
  mockDeletePR.mockResolvedValue({});
  vi.spyOn(inventoryService, 'listTeams').mockResolvedValue([{ id: 'dept-1', name: 'Operations', detail: 'OPS' }]);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(toast, 'success').mockReturnValue('toast-id');
  vi.spyOn(toast, 'error').mockReturnValue('toast-id');
  vi.spyOn(toast, 'warning').mockReturnValue('toast-id');
  vi.spyOn(toast, 'info').mockReturnValue('toast-id');
  mockUseShellBridgePR.mockReturnValue({
    effectiveFlagsLoaded: true,
    getFeatureState: () => 'enabled',
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PRListPage', () => {
  describe('Given the page renders', () => {
    it('When loaded / Then shows Purchase Requisitions heading', async () => {
      render(<PRListPage />);
      await waitFor(() => {
        expect(screen.getByText('Purchase Requisitions')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows New Requisition button', async () => {
      render(<PRListPage />);
      await waitFor(() => {
        expect(screen.getByText('New Requisition')).toBeInTheDocument();
      });
    });
  });

  describe('Given PRs loaded', () => {
    it('When PRs exist / Then shows PR status', async () => {
      mockGetPRs.mockResolvedValue([makePR()]);
      render(<PRListPage />);
      await waitFor(() => {
        expect(screen.getByText('draft')).toBeInTheDocument();
      });
    });

    it('When PRs exist / Then shows requester name', async () => {
      mockGetPRs.mockResolvedValue([makePR()]);
      render(<PRListPage />);
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });
    });

    it('When View Details button clicked / Then navigates to PR detail', async () => {
      mockGetPRs.mockResolvedValue([makePR()]);
      render(<PRListPage />);
      await waitFor(() => screen.getByText('View Details →'));
      fireEvent.click(screen.getByText('View Details →'));
      expect(mockNavigate).toHaveBeenCalledWith('/procurement/pr/pr-1');
    });
  });

  describe('Given no PRs', () => {
    it('When list empty / Then shows no PRs message', async () => {
      render(<PRListPage />);
      await waitFor(() => {
        expect(screen.getByText('No purchase requisitions found.')).toBeInTheDocument();
      });
    });
  });

  describe('Given create PR flow', () => {
    it('When New Requisition clicked / Then shows PR form', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => {
        expect(screen.getByText('Create New Requisition')).toBeInTheDocument();
      });
    });

    it('When form open / Then shows description field', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => {
        expect(screen.getByPlaceholderText('What is being requested...')).toBeInTheDocument();
      });
    });

    it('When form submitted with item selected / Then calls createPR with correct payload', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByPlaceholderText('What is being requested...'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.change(screen.getByPlaceholderText('What is being requested...'), { target: { value: 'Need pens' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => {
        expect(mockCreatePR).toHaveBeenCalledWith(expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({ item_id: 'item-1', quantity: 1 }),
          ]),
        }));
      });
    });
  });

  describe('Given a requisition captures ERP sourcing context', () => {
    const openForm = async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByPlaceholderText('What is being requested...'));
    };

    const fillMandatory = () => {
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      fireEvent.change(dateInput, { target: { value: '2026-09-30' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
    };

    it('When the form opens / Then priority defaults to Normal', async () => {
      await openForm();
      expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Urgent' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('When a priority is chosen / Then createPR carries it', async () => {
      await openForm();
      fireEvent.click(screen.getByRole('button', { name: 'Urgent' }));
      fillMandatory();
      fireEvent.submit(document.querySelector('form')!);

      await waitFor(() => {
        expect(mockCreatePR).toHaveBeenCalledWith(expect.objectContaining({ priority: 'urgent' }));
      });
    });

    it('When budget and justification are entered / Then both reach the API', async () => {
      await openForm();
      fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '5000' } });
      fireEvent.change(screen.getByPlaceholderText('e.g. CC-OPS-2026'), { target: { value: 'CC-OPS-01' } });
      fireEvent.change(
        screen.getByPlaceholderText(/Why this spend is needed/i),
        { target: { value: 'Line 2 stops without it' } },
      );
      fillMandatory();
      fireEvent.submit(document.querySelector('form')!);

      await waitFor(() => {
        expect(mockCreatePR).toHaveBeenCalledWith(expect.objectContaining({
          budget_amount: 5000,
          budget_code: 'CC-OPS-01',
          justification: 'Line 2 stops without it',
        }));
      });
    });

    it('When a department is selected / Then department_id is sent', async () => {
      await openForm();
      await waitFor(() => expect(screen.getByRole('option', { name: 'Operations (OPS)' })).toBeInTheDocument());
      fireEvent.change(screen.getByTestId('department-selector'), { target: { value: 'dept-1' } });
      fillMandatory();
      fireEvent.submit(document.querySelector('form')!);

      await waitFor(() => {
        expect(mockCreatePR).toHaveBeenCalledWith(expect.objectContaining({ department_id: 'dept-1' }));
      });
    });

    it('When departments exist in People Connect / Then the dropdown lists them (Pulse d0913906)', async () => {
      await openForm();
      await waitFor(() => expect(screen.getByRole('option', { name: 'Operations (OPS)' })).toBeInTheDocument());
      expect(inventoryService.listTeams).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/No departments are set up yet/)).not.toBeInTheDocument();
    });

    it('When the org has no departments / Then an accurate empty state with guidance is shown', async () => {
      vi.spyOn(inventoryService, 'listTeams').mockResolvedValue([]);
      await openForm();
      await waitFor(() => expect(screen.getByText(/No departments are set up yet/)).toBeInTheDocument());
      expect(screen.getByText(/People Connect > Departments/)).toBeInTheDocument();
    });

    it('When departments fail to load / Then an error with guidance is shown instead of a false empty state', async () => {
      vi.spyOn(inventoryService, 'listTeams').mockRejectedValue(new Error('Request failed (403)'));
      await openForm();
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/could not be loaded/));
      expect(screen.queryByText(/No departments are set up yet/)).not.toBeInTheDocument();
    });

    it('When nothing optional is filled / Then optional context is omitted rather than sent empty', async () => {
      await openForm();
      fillMandatory();
      fireEvent.submit(document.querySelector('form')!);

      await waitFor(() => expect(mockCreatePR).toHaveBeenCalled());
      const payload = mockCreatePR.mock.calls[0][0];
      expect(payload.department_id).toBeUndefined();
      expect(payload.project_id).toBeUndefined();
      expect(payload.budget_amount).toBeUndefined();
      expect(payload.priority).toBe('normal');
    });

    it('When a line has UOM and a delivery date / Then they ride on the line', async () => {
      await openForm();
      fillMandatory();
      fireEvent.change(screen.getByLabelText('Unit of measure'), { target: { value: 'BAG' } });
      fireEvent.change(screen.getByLabelText('Required delivery date'), { target: { value: '2026-09-25' } });
      fireEvent.submit(document.querySelector('form')!);

      await waitFor(() => {
        expect(mockCreatePR).toHaveBeenCalledWith(expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({ uom: 'BAG', required_delivery_date: '2026-09-25' }),
          ]),
        }));
      });
    });
  });

  describe('Given the requisition list', () => {
    it('When a PR has a server-assigned number / Then it is shown instead of the raw id', async () => {
      mockGetPRs.mockResolvedValue([makePR({ pr_number: 'PR-2026-0042', priority: 'urgent', title: 'Cement top-up' })]);
      render(<PRListPage />);

      await waitFor(() => {
        expect(screen.getByText('PR-2026-0042')).toBeInTheDocument();
      });
      expect(screen.getByText('urgent')).toBeInTheDocument();
      expect(screen.getByText('Cement top-up')).toBeInTheDocument();
    });

    it('When a PR is normal priority / Then no priority chip clutters the row', async () => {
      mockGetPRs.mockResolvedValue([makePR({ pr_number: 'PR-2026-0043', priority: 'normal' })]);
      render(<PRListPage />);

      await waitFor(() => screen.getByText('PR-2026-0043'));
      expect(screen.queryByText('normal')).not.toBeInTheDocument();
    });
  });

  describe('Given PR deletion', () => {
    it('When delete clicked on draft PR / Then calls deletePR after confirm', async () => {
      mockGetPRs.mockResolvedValue([makePR({ status: 'draft' })]);
      render(<PRListPage />);
      await waitFor(() => screen.getByText('Delete'));
      fireEvent.click(screen.getByText('Delete'));
      await waitFor(() => {
        expect(mockDeletePR).toHaveBeenCalledWith('pr-1');
      });
    });

    it('When approved PR has no delete button / Then Delete is not shown', async () => {
      mockGetPRs.mockResolvedValue([makePR({ status: 'approved' })]);
      render(<PRListPage />);
      await waitFor(() => screen.getByText('approved'));
      // Approved PRs have no Delete button — only draft/rejected do
      expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    });
  });

  describe('Given PR creation validation guards (bug fix: 400 on submit)', () => {
    it('When no items added / Then blocks submit with alert and does not call createPR', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      expect(toast.warning).toHaveBeenCalledWith('Please add at least one item before submitting.');
      expect(mockCreatePR).not.toHaveBeenCalled();
    });

    it('When item row added but no product selected / Then blocks with unselected-product alert', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      expect(toast.warning).toHaveBeenCalledWith('Please select a product for all item rows before submitting.');
      expect(mockCreatePR).not.toHaveBeenCalled();
    });

    it('When item selected but quantity set to 0 / Then blocks with quantity alert', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const qtyInput = screen.getByPlaceholderText('Qty');
      fireEvent.change(qtyInput, { target: { value: '0' } });
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      expect(toast.warning).toHaveBeenCalledWith('All items must have a quantity greater than 0.');
      expect(mockCreatePR).not.toHaveBeenCalled();
    });

    it('When createPR rejects / Then shows actual backend error message (not generic)', async () => {
      mockCreatePR.mockRejectedValue(new Error('Item ID is required'));
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Item ID is required');
      });
      expect(toast.error).not.toHaveBeenCalledWith('Failed to create PR');
    });

    it('When item selected / Then item_id is the resolved UUID not an empty string', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => expect(mockCreatePR).toHaveBeenCalled());
      const payload = mockCreatePR.mock.calls[0][0];
      expect(payload.items[0].item_id).toBe('item-1');
      expect(payload.items[0].item_id).not.toBe('');
    });

    it('When non-Error thrown by createPR / Then falls back to generic message', async () => {
      mockCreatePR.mockRejectedValue('unexpected string error');
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Failed to create PR');
      });
    });
  });

  describe('Given required-date validation (stale-closure bug fix)', () => {
    it('When submitted without required_date / Then blocks with date alert and does not call createPR', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      // Do NOT fill in the date — formData.required_date stays ''
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      expect(toast.warning).toHaveBeenCalledWith('Required Date is mandatory. Please select a date before submitting.');
      expect(mockCreatePR).not.toHaveBeenCalled();
    });

    it('When description changed after date filled / Then date is preserved (no stale closure)', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      // Fill date first
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-12-31' } });
      // Then change description — would overwrite date if closure is stale
      const textarea = screen.getByPlaceholderText('What is being requested...');
      fireEvent.change(textarea, { target: { value: 'Test justification' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => expect(mockCreatePR).toHaveBeenCalled());
      const payload = mockCreatePR.mock.calls[0][0];
      expect(payload.required_date).toBe('2025-12-31');
      expect(payload.description).toBe('Test justification');
    });

    it('When date filled after description / Then description is preserved (reverse order)', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      // Fill description first
      const textarea = screen.getByPlaceholderText('What is being requested...');
      fireEvent.change(textarea, { target: { value: 'Office supplies' } });
      // Then fill date
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      if (dateInput) fireEvent.change(dateInput, { target: { value: '2025-06-15' } });
      fireEvent.click(screen.getByText('+ Add Item'));
      fireEvent.click(screen.getByText('Select Item'));
      const form = document.querySelector('form');
      if (form) fireEvent.submit(form);
      await waitFor(() => expect(mockCreatePR).toHaveBeenCalled());
      const payload = mockCreatePR.mock.calls[0][0];
      expect(payload.description).toBe('Office supplies');
      expect(payload.required_date).toBe('2025-06-15');
    });
  });

  describe('Given the Comb Modal for the requisition form', () => {
    it('When New Requisition clicked / Then a dialog titled Create New Requisition opens', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('When Cancel clicked / Then dialog is removed from DOM', async () => {
      render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      await waitFor(() => screen.getByText('Create New Requisition'));
      fireEvent.click(screen.getByText('Cancel'));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    });
  });

  describe('Given effectiveFlagsLoaded is false (matrix still resolving)', () => {
    it('When page renders / Then New Requisition button is not shown', async () => {
      mockUseShellBridgePR.mockReturnValue({
        effectiveFlagsLoaded: false,
        getFeatureState: () => 'enabled',
      });
      render(<PRListPage />);
      await waitFor(() => expect(screen.getByText('Purchase Requisitions')).toBeInTheDocument());
      expect(screen.queryByText('New Requisition')).not.toBeInTheDocument();
    });

    it('When effectiveFlagsLoaded becomes true with enabled flag / Then New Requisition button appears', async () => {
      mockUseShellBridgePR.mockReturnValue({
        effectiveFlagsLoaded: true,
        getFeatureState: () => 'enabled',
      });
      render(<PRListPage />);
      await waitFor(() => expect(screen.getByText('New Requisition')).toBeInTheDocument());
    });
  });
  describe('Feature: sourcing context after unmount', () => {
    it('Given the form is open and sourcing lookups pending / When page unmounts / Then no unhandled error is raised', async () => {
      const errors: any[] = [];
      const onErr = (e: any) => errors.push(e);
      process.on('unhandledRejection', onErr);
      const { unmount } = render(<PRListPage />);
      await waitFor(() => screen.getByText('New Requisition'));
      fireEvent.click(screen.getByText('New Requisition'));
      unmount();
      await new Promise((r) => setTimeout(r, 20));
      process.off('unhandledRejection', onErr);
      expect(errors).toHaveLength(0);
    });
  });
});
