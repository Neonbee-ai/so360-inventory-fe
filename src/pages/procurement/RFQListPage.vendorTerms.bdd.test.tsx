import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../services/rfqService', () => ({
  rfqService: { getRFQs: vi.fn().mockResolvedValue([]), createRFQ: vi.fn().mockResolvedValue({ rfq_number: 'RFQ-1' }) },
}));
vi.mock('../../services/procurementService', () => ({ procurementService: { getPRs: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../services/vendorService', () => ({
  vendorService: { getVendors: vi.fn().mockResolvedValue([{ id: 'v1', name: 'Acme' }, { id: 'v2', name: 'Zenith' }]) },
}));
vi.mock('../../services/vendorCollabService', () => ({
  vendorCollabService: { searchEligible: () => Promise.reject(new Error('unavailable')), openCommitmentReviews: () => Promise.resolve([]) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../components/ItemSearchSelector', () => ({
  __esModule: true,
  default: ({ onSelect }: any) => (
    <button type="button" onClick={() => onSelect({ id: 'item-1', name: 'Desk', sku: 'DSK-1', price: 9 })}>Pick item</button>
  ),
}));
vi.mock('../../utils/formatters', () => ({
  useInventoryFormatters: () => ({
    toBusinessDate: (d: any) => String(d).slice(0, 10),
    businessToday: () => '2026-09-15',
    startOfBusinessDayUtc: (d: string) => new Date(`${d}T00:00:00Z`),
    endOfBusinessDayUtcExclusive: (d: string) => new Date(`${d}T00:00:00Z`),
    formatDate: (d: string) => d ?? '',
    formatDateTime: (d: string) => d ?? '',
    formatCurrency: (v: number) => `$${v}`,
    formatNumber: (n: number) => String(n),
    currency: 'USD', locale: 'en-US', timezone: 'UTC',
  }),
  useInventoryCurrencySymbol: () => '$',
}));

import RFQListPage from './RFQListPage';
import { inventoryService } from '../../services/inventoryService';
import { rfqService } from '../../services/rfqService';
import { procurementService } from '../../services/procurementService';
import { vendorService } from '../../services/vendorService';

const LINK = { vendor_id: 'v1', vendor_sku: 'ACME-77', last_price: 12.5, lead_time_days: 7 };

const openForm = async () => {
  render(<RFQListPage />);
  await waitFor(() => expect(document.querySelector('[data-slot="primary"]')).toBeTruthy());
  fireEvent.click(document.querySelector('[data-slot="primary"] button') as HTMLElement);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Acme' })).toBeInTheDocument());
};
const pickItem = () => {
  fireEvent.click(screen.getByText('+ Add Line'));
  fireEvent.click(screen.getByText('Pick item'));
};

beforeEach(() => {
  vi.restoreAllMocks();
  // restoreAllMocks also clears vi.fn() implementations from the vi.mock factories; re-arm them.
  vi.mocked(rfqService.getRFQs).mockResolvedValue([]);
  vi.mocked(procurementService.getPRs).mockResolvedValue([]);
  vi.mocked(vendorService.getVendors).mockResolvedValue([{ id: 'v1', name: 'Acme' }, { id: 'v2', name: 'Zenith' }] as any);
});

describe('RFQ line picker prefills supplier terms (Pulse e42a8604)', () => {
  it('Given exactly one vendor is invited / When an item that vendor supplies is picked / Then the target price is prefilled and terms are shown', async () => {
    const spy = vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    pickItem();
    await waitFor(() => expect(screen.getByLabelText('Target price for line 1')).toHaveValue(12.5));
    expect(spy).toHaveBeenCalledWith('item-1');
    expect(screen.getByTestId('supplier-terms-0')).toHaveTextContent('Supplier SKU ACME-77');
  });

  it('Given two vendors are invited / When an item is picked / Then no vendor price is imposed and the supplier endpoint is not called', async () => {
    const spy = vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zenith' }));
    pickItem();
    expect(screen.getByLabelText('Target price for line 1')).toHaveValue(9);
    expect(spy).not.toHaveBeenCalled();
  });

  it('Given prefilled from one vendor / When a second vendor is invited / Then the catalog target price returns', async () => {
    vi.spyOn(inventoryService, 'listItemVendors').mockResolvedValue([LINK]);
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    pickItem();
    await waitFor(() => expect(screen.getByLabelText('Target price for line 1')).toHaveValue(12.5));
    fireEvent.click(screen.getByRole('button', { name: 'Zenith' }));
    await waitFor(() => expect(screen.getByLabelText('Target price for line 1')).toHaveValue(9));
    expect(screen.queryByTestId('supplier-terms-0')).not.toBeInTheDocument();
  });

  it('Given the user typed a target price / When terms arrive / Then it is kept', async () => {
    let release: (v: any[]) => void = () => {};
    vi.spyOn(inventoryService, 'listItemVendors').mockReturnValue(new Promise((r) => { release = r; }));
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    pickItem();
    fireEvent.change(screen.getByLabelText('Target price for line 1'), { target: { value: '20' } });
    release([LINK]);
    await waitFor(() => expect(screen.getByTestId('supplier-terms-0')).toBeInTheDocument());
    expect(screen.getByLabelText('Target price for line 1')).toHaveValue(20);
  });

  it('Given the lookup fails / When an item is picked / Then the line is unchanged', async () => {
    vi.spyOn(inventoryService, 'listItemVendors').mockRejectedValue(new Error('403'));
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    pickItem();
    await waitFor(() => expect(inventoryService.listItemVendors).toHaveBeenCalled());
    expect(screen.getByLabelText('Target price for line 1')).toHaveValue(9);
  });
});
