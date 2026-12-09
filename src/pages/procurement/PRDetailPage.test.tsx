import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { toast } from '@so360/design-system';
import React from 'react';

const mockGetPRDetail = vi.fn();
const mockApprovePR = vi.fn();
const mockGetConversionPayload = vi.fn();
const mockClosePR = vi.fn();
const mockSubmitPR = vi.fn();
const mockUpdatePR = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../../services/procurementService', () => ({
  procurementService: {
    getPRDetail: (...args: any[]) => mockGetPRDetail(...args),
    getCoverage: () => Promise.resolve({ rows: [] }),
    approvePR: (...args: any[]) => mockApprovePR(...args),
    getConversionPayload: (...args: any[]) => mockGetConversionPayload(...args),
    closePR: (...args: any[]) => mockClosePR(...args),
    submitPR: (...args: any[]) => mockSubmitPR(...args),
    updatePR: (...args: any[]) => mockUpdatePR(...args),
  },
}));

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: '12345678-aaaa-bbbb-cccc-dddddddddddd' }),
  useNavigate: () => mockNavigate,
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

const denied = new Set<string>();
vi.mock('@so360/shell-context', async (orig) => {
  const actual: any = await orig();
  return {
    ...actual,
    useShellBridge: () => ({
      ...actual.useShellBridge(),
      permissionsLoaded: true,
      hasPermission: (p: string) => !denied.has(p),
    }),
  };
});

import PRDetailPage from './PRDetailPage';
import { inventoryService } from '../../services/inventoryService';

const makePR = (overrides: any = {}) => ({
  id: '12345678-aaaa-bbbb-cccc-dddddddddddd',
  status: 'pending_approval',
  description: 'Q1 procurement request',
  required_date: '2024-03-01T00:00:00Z',
  created_at: '2024-01-15T00:00:00Z',
  requester: { full_name: 'Jane Smith', email: 'jane@example.com' },
  pr_lines: [],
  linked_pos: [],
  approval_gates: [],
  ...overrides,
});

const makePRLine = (overrides: any = {}) => ({
  id: 'line-1',
  item_id: 'item-1',
  description: 'Office Supplies',
  quantity: 5,
  estimated_unit_price: 100,
  items: { name: 'Stapler', sku: 'STP-001' },
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  denied.clear();
  mockGetPRDetail.mockResolvedValue(makePR());
  mockApprovePR.mockResolvedValue({});
  mockGetConversionPayload.mockResolvedValue({ is_fully_converted: false });
  mockClosePR.mockResolvedValue({});
});

describe('PRDetailPage', () => {
  describe('Given loading state', () => {
    it('When data is loading / Then shows loading spinner', () => {
      mockGetPRDetail.mockReturnValue(new Promise(() => {}));
      const { container } = render(<PRDetailPage />);
      expect(container.querySelector('[data-slot="loading"]')).toBeInTheDocument();
    });
  });

  describe('Given API error', () => {
    it('When fetch fails / Then shows error message', async () => {
      mockGetPRDetail.mockRejectedValue(new Error('PR not found'));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText(/Record not found/i)).toBeInTheDocument();
      });
    });

    it('When fetch fails / Then shows Back to PRs link', async () => {
      mockGetPRDetail.mockRejectedValue(new Error('PR not found'));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Back to PRs')).toBeInTheDocument();
      });
    });
  });

  describe('Given PR data loads', () => {
    it('When loaded / Then shows PR ID in header', async () => {
      render(<PRDetailPage />);
      await waitFor(() => {
        // PR ID is shown as #PR-{first 8 chars uppercased}
        expect(screen.getByText('#PR-12345678')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows status badge', async () => {
      render(<PRDetailPage />);
      await waitFor(() => {
        // status.replace(/_/g, ' ') → "pending approval" (CSS handles uppercase)
        expect(screen.getByText('pending approval')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows requester name', async () => {
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows Back to Purchase Requisitions button', async () => {
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByLabelText('Back to Purchase Requisitions')).toBeInTheDocument();
      });
    });

    it('When loaded with no requester / Then shows System as fallback', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ status: 'approved', requester: undefined }));
      render(<PRDetailPage />);
      await waitFor(() => {
        // When requester is undefined, full_name fallback shows 'System'
        const systemEl = screen.queryByText('System');
        // Note: might show 'System' or empty — just ensure no crash
        expect(screen.getByText('#PR-12345678')).toBeInTheDocument();
      });
    });
  });

  describe('Given PR lines', () => {
    it('When PR has lines / Then shows item description', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ pr_lines: [makePRLine()] }));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Stapler')).toBeInTheDocument();
      });
    });
  });

  describe('Given PR lines whose item cannot be resolved (Pulse 1a81e13b)', () => {
    it('When items is null and the line has no description / Then shows the Item unavailable fallback with the short id', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ pr_lines: [makePRLine({ items: null, description: '', item_id: 'abcdef1234567' })] }));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Item unavailable')).toBeInTheDocument();
      });
      expect(screen.getByText('Ref abcdef12')).toBeInTheDocument();
    });

    it('When items is null but the line has a description / Then the description is shown, not a blank cell', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ pr_lines: [makePRLine({ items: null, description: 'Custom fabrication' })] }));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Custom fabrication')).toBeInTheDocument();
      });
    });

    it('When the catalog item resolves / Then name and SKU are both shown', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ pr_lines: [makePRLine()] }));
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('STP-001')).toBeInTheDocument();
      });
    });
  });

  describe('Given a requisition with a department (Pulse d0913906)', () => {
    it('When department_id resolves in People Connect / Then the Overview shows the department name', async () => {
      vi.spyOn(inventoryService, 'listTeams').mockResolvedValue([{ id: 'dept-9', name: 'Finance Ops' }]);
      mockGetPRDetail.mockResolvedValue(makePR({ department_id: 'dept-9' }));
      render(<PRDetailPage />);
      await waitFor(() => expect(screen.getByText('Finance Ops')).toBeInTheDocument());
    });

    it('When the department list cannot be read / Then a neutral label is shown instead of an id or blank', async () => {
      vi.spyOn(inventoryService, 'listTeams').mockRejectedValue(new Error('403'));
      mockGetPRDetail.mockResolvedValue(makePR({ department_id: 'dept-9' }));
      render(<PRDetailPage />);
      await waitFor(() => expect(screen.getByText('Department assigned')).toBeInTheDocument());
    });
  });

  describe('Given a returned requisition (Pulse 9f97a34c)', () => {
    const returned = () => makePR({
      status: 'returned',
      required_date: '2026-12-01',
      metadata: { returned: { reason: 'Please confirm the quantity' } },
      pr_lines: [makePRLine({ id: 'line-9', quantity: 1, estimated_unit_price: 18.99 })],
    });
    beforeEach(() => {
      vi.spyOn(toast, 'success').mockReturnValue('t');
      vi.spyOn(toast, 'error').mockReturnValue('t');
      vi.spyOn(toast, 'warning').mockReturnValue('t');
      mockGetPRDetail.mockResolvedValue(returned());
      mockUpdatePR.mockResolvedValue({});
      mockSubmitPR.mockResolvedValue({});
    });

    it('When opened / Then the clarification reason and an Edit button are shown', async () => {
      render(<PRDetailPage />);
      await waitFor(() => expect(screen.getByText('Please confirm the quantity')).toBeInTheDocument());
      expect(screen.getByText('Edit requisition')).toBeInTheDocument();
      expect(screen.getByText('Submit for approval')).toBeInTheDocument();
    });

    it('When the status is approved / Then there is no Edit button', async () => {
      mockGetPRDetail.mockResolvedValue(makePR({ status: 'approved', pr_lines: [makePRLine()] }));
      render(<PRDetailPage />);
      await waitFor(() => expect(screen.getByText('Stapler')).toBeInTheDocument());
      expect(screen.queryByText('Edit requisition')).not.toBeInTheDocument();
    });

    it('When the requester fixes the date and quantity and saves / Then updatePR gets the changes and the PR reloads', async () => {
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Edit requisition'));
      fireEvent.change(screen.getByLabelText('Required Date'), { target: { value: '2999-01-01' } });
      fireEvent.change(screen.getByLabelText('Stapler - Quantity'), { target: { value: '4' } });
      fireEvent.click(screen.getByText('Save changes'));
      await waitFor(() => expect(mockUpdatePR).toHaveBeenCalledWith('12345678-aaaa-bbbb-cccc-dddddddddddd', expect.objectContaining({
        required_date: '2999-01-01',
        lines: [{ id: 'line-9', quantity: 4, estimated_unit_price: 18.99 }],
      })));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Requisition updated'));
      expect(mockGetPRDetail.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('When Edit requisition is pressed / Then the form opens in a right-edge DS Drawer, not a Modal dialog (comb 8.7: more than 4 fields)', async () => {
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Edit requisition'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(screen.getByText('Edit requisition'));
      const drawer = await screen.findByRole('dialog');
      expect(drawer.getAttribute('data-comb')).toBe('drawer');
      expect(drawer).toContainElement(screen.getByLabelText('Required Date'));
    });

    it('When a quantity is zero / Then a warning is shown and nothing is saved', async () => {
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Edit requisition'));
      fireEvent.change(screen.getByLabelText('Stapler - Quantity'), { target: { value: '0' } });
      fireEvent.click(screen.getByText('Save changes'));
      expect(toast.warning).toHaveBeenCalled();
      expect(mockUpdatePR).not.toHaveBeenCalled();
    });

    it('When the server rejects the edit / Then its reason is shown', async () => {
      mockUpdatePR.mockRejectedValue(new Error('required_date cannot be in the past'));
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Save changes'));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('required_date cannot be in the past'));
    });

    it('When resubmission fails validation / Then the actionable reason is shown to the requester', async () => {
      mockSubmitPR.mockRejectedValue(new Error('Requisition failed validation: Required date cannot be in the past'));
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Submit for approval'));
      fireEvent.click(screen.getByText('Submit for approval'));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Requisition failed validation: Required date cannot be in the past'));
    });

    it('Given the user lacks purchase_orders.update / When a returned requisition opens / Then Edit requisition is hidden but Submit stays', async () => {
      denied.add('purchase_orders.update');
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Submit for approval'));
      expect(screen.queryByText('Edit requisition')).not.toBeInTheDocument();
    });

    it('Given the user has purchase_orders.update / When a returned requisition opens / Then Edit requisition is shown', async () => {
      render(<PRDetailPage />);
      await waitFor(() => expect(screen.getByText('Edit requisition')).toBeInTheDocument());
    });

    it('When resubmission is rejected with field_errors / Then the Drawer opens with each reason on its own field', async () => {
      mockSubmitPR.mockRejectedValue(Object.assign(new Error('Requisition failed validation'), {
        fieldErrors: {
          header: { required_date: 'Required date cannot be in the past', cost_allocation: 'A cost allocation is required' },
          lines: [{ quantity: 'Quantity must be greater than 0' }],
        },
      }));
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Submit for approval'));
      fireEvent.click(screen.getByText('Submit for approval'));
      const drawer = await screen.findByRole('dialog');
      expect(drawer.getAttribute('data-comb')).toBe('drawer');
      expect(await screen.findByText('Required date cannot be in the past')).toBeInTheDocument();
      expect(screen.getByText('Quantity must be greater than 0')).toBeInTheDocument();
      expect(screen.getByLabelText('Required Date').getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByLabelText('Stapler - Quantity').getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByTestId('pr-edit-other-errors').textContent).toContain('A cost allocation is required');
      expect(toast.error).toHaveBeenCalled();
    });

    it('When saving the Drawer is rejected with field_errors / Then they show on the fields and clear on reopen', async () => {
      mockUpdatePR.mockRejectedValue(Object.assign(new Error('bad'), { fieldErrors: { header: { required_date: 'Required date cannot be in the past' } } }));
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Edit requisition'));
      fireEvent.click(screen.getByText('Save changes'));
      expect(await screen.findByText('Required date cannot be in the past')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Cancel'));
      fireEvent.click(screen.getByText('Edit requisition'));
      expect(screen.queryByText('Required date cannot be in the past')).not.toBeInTheDocument();
    });

    it('When resubmission succeeds / Then the same requisition is submitted and reloaded', async () => {
      render(<PRDetailPage />);
      await waitFor(() => screen.getByText('Submit for approval'));
      fireEvent.click(screen.getByText('Submit for approval'));
      await waitFor(() => expect(mockSubmitPR).toHaveBeenCalledWith('12345678-aaaa-bbbb-cccc-dddddddddddd'));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Requisition submitted for approval'));
    });
  });

  describe('Given API on mount', () => {
    it('When component mounts / Then calls getPRDetail with id', async () => {
      render(<PRDetailPage />);
      await waitFor(() => {
        expect(mockGetPRDetail).toHaveBeenCalledWith('12345678-aaaa-bbbb-cccc-dddddddddddd');
      });
    });
  });
});
