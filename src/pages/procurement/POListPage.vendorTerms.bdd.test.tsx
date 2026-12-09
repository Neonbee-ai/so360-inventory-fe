import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockGetPOs = vi.fn();
const mockGetVendors = vi.fn();
const mockGetPRs = vi.fn();

vi.mock('../../services/procurementService', () => ({
  procurementService: {
    getPOs: (...args: any[]) => mockGetPOs(...args),
    getPRs: (...args: any[]) => mockGetPRs(...args),
    getConversionPayload: vi.fn(),
    createPO: vi.fn(),
  },
}));

vi.mock('../../services/vendorService', () => ({
  vendorService: {
    getVendors: (...args: any[]) => mockGetVendors(...args),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/procurement/po', state: null }),
}));

const mockUseShellBridgePO = vi.fn();
// Mutable shell used by useAuth() via ShellContext — tests flip `granted` to
// simulate roles with/without `suppliers.read`.
const shellCtxValue = vi.hoisted(() => {
  const ctx: any = {
    permissionsLoaded: true,
    granted: ['purchase_orders.read', 'suppliers.read'],
    hasPermission: (code: string) => ctx.granted.includes(code),
  };
  return ctx;
});
vi.mock('@so360/shell-context', async () => ({
  ShellContext: (await import('react')).createContext<any>(shellCtxValue),
  useBusinessSettings: () => ({ settings: { base_currency: 'USD', is_tax_inclusive_pricing: false } }),
  useActivity: () => ({ recordActivity: async () => {} }),
  useShellBridge: (...args: any[]) => mockUseShellBridgePO(...args),
  useQuota: () => ({ getQuota: () => null, isExceeded: () => false }),
  useSandboxLimit: () => ({ isSandboxMode: false, sandboxEntryLimit: null, limitItems: (items: any[]) => items, isLimited: false }),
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
    currency: 'USD', locale: 'en-US', timezone: 'UTC',
  }),
}));

vi.mock('../../components/ItemSearchSelector', () => ({
  __esModule: true,
  default: ({ onSelect }: any) => (
    <button type="button" onClick={() => onSelect({ id: 'item-1', name: 'Desk', sku: 'DSK-1', price: 9 })}>Pick item</button>
  ),
}));
vi.mock('../../services/vendorCollabService', () => ({
  vendorCollabService: {
    searchEligible: () => Promise.reject(new Error('unavailable')),
    openCommitmentReviews: () => Promise.resolve([]),
  },
}));

import POListPage from './POListPage';
import { inventoryService } from '../../services/inventoryService';

const LINK = { vendor_id: 'v1', vendor_sku: 'ACME-77', last_price: '12.5', lead_time_days: 7 };

beforeEach(() => {
  vi.clearAllMocks();
  shellCtxValue.permissionsLoaded = true;
  shellCtxValue.granted = ['purchase_orders.read', 'suppliers.read'];
  mockGetPOs.mockResolvedValue([]);
  mockGetVendors.mockResolvedValue([{ id: 'v1', name: 'Acme' }, { id: 'v2', name: 'Other' }]);
  mockGetPRs.mockResolvedValue([]);
  mockUseShellBridgePO.mockReturnValue({
    isFeatureEnabled: () => true,
    currentOrg: { id: 'org-1', name: 'Test Org' },
    effectiveFlagsLoaded: true,
    getFeatureState: () => 'enabled',
  });
});

const openForm = async () => {
  render(<POListPage />);
  await waitFor(() => screen.getByText('New PO'));
  fireEvent.click(screen.getByText('New PO'));
  await screen.findByRole('dialog');
  await waitFor(() => expect(screen.getByRole('option', { name: 'Acme' })).toBeInTheDocument());
};
const chooseVendor = (id: string) => fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: id } });
const addAndPickItem = () => {
  fireEvent.click(screen.getByText('+ Add Item'));
  fireEvent.click(screen.getByText('Pick item'));
};

describe('PO line picker prefills supplier terms (Pulse e42a8604)', () => {
  it('Given a vendor is chosen / When an item that vendor supplies is picked / Then price, supplier SKU and lead time are prefilled', async () => {
    const spy = vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    chooseVendor('v1');
    addAndPickItem();
    await waitFor(() => expect(screen.getByLabelText('Unit Price')).toHaveValue(12.5));
    expect(spy).toHaveBeenCalledWith('item-1');
    expect(screen.getByLabelText('Description')).toHaveValue('Supplier SKU: ACME-77');
    expect(screen.getByTestId('supplier-terms-0')).toHaveTextContent('Lead time 7 days');
  });

  it('Given an item is picked first / When the vendor is chosen afterwards / Then the terms are applied then', async () => {
    vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    addAndPickItem();
    expect(screen.getByLabelText('Unit Price')).toHaveValue(9);
    chooseVendor('v1');
    await waitFor(() => expect(screen.getByLabelText('Unit Price')).toHaveValue(12.5));
  });

  it('Given prefilled terms / When the vendor changes to one that does not supply the item / Then the catalog price returns and the note is cleared', async () => {
    vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    chooseVendor('v1');
    addAndPickItem();
    await waitFor(() => expect(screen.getByLabelText('Unit Price')).toHaveValue(12.5));
    chooseVendor('v2');
    await waitFor(() => expect(screen.getByLabelText('Unit Price')).toHaveValue(9));
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.queryByTestId('supplier-terms-0')).not.toBeInTheDocument();
  });

  it('Given the user typed a price / When terms arrive / Then the typed price is kept', async () => {
    let release: (v: any[]) => void = () => {};
    vi.spyOn(inventoryService, 'listItemVendors').mockReturnValue(new Promise((r) => { release = r; }));
    await openForm();
    chooseVendor('v1');
    addAndPickItem();
    fireEvent.change(screen.getByLabelText('Unit Price'), { target: { value: '15' } });
    release([LINK]);
    await waitFor(() => expect(screen.getByTestId('supplier-terms-0')).toBeInTheDocument());
    expect(screen.getByLabelText('Unit Price')).toHaveValue(15);
  });

  it('Given the supplier lookup fails (403 / flag off) / When an item is picked / Then the line keeps the catalog price and nothing breaks', async () => {
    vi.spyOn(inventoryService, 'listItemVendors').mockRejectedValue(new Error('403'));
    await openForm();
    chooseVendor('v1');
    addAndPickItem();
    await waitFor(() => expect(inventoryService.listItemVendors).toHaveBeenCalled());
    expect(screen.getByLabelText('Unit Price')).toHaveValue(9);
    expect(screen.queryByTestId('supplier-terms-0')).not.toBeInTheDocument();
  });

  it('Given the vendor_products flag is off / When vendor and item are chosen / Then the supplier endpoint is never called', async () => {
    mockUseShellBridgePO.mockReturnValue({
      isFeatureEnabled: (f: string) => f !== 'submodule:inventory:vendor_products',
      currentOrg: { id: 'org-1', name: 'Test Org' },
      effectiveFlagsLoaded: true,
      getFeatureState: () => 'enabled',
    });
    const spy = vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    chooseVendor('v1');
    addAndPickItem();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Unit Price')).toHaveValue(9);
  });
});
