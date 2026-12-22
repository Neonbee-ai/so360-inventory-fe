import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockGetVendorDetail = vi.fn();
const mockUpdateVendor = vi.fn();
const mockDeleteVendor = vi.fn();
const mockRateVendor = vi.fn();
const mockNavigate = vi.fn();

// Pulse 4ab4225d: the multi-line invoice page flag is OFF here, so Create Invoice keeps the legacy modal.
vi.mock('@so360/shell-context', async () => ({
  ...(await vi.importActual<any>('@so360/shell-context')),
  useShellBridge: () => ({ isFeatureEnabled: (k: string) => k !== 'submodule:inventory:vendor_invoice_lines' }),
}));
vi.mock('../../services/vendorService', () => ({
  vendorService: {
    getVendorDetail: (...args: any[]) => mockGetVendorDetail(...args),
    updateVendor: (...args: any[]) => mockUpdateVendor(...args),
    deleteVendor: (...args: any[]) => mockDeleteVendor(...args),
    rateVendor: (...args: any[]) => mockRateVendor(...args),
  },
}));

const mockRetry = vi.hoisted(() => vi.fn());
vi.mock('../../services/procurementService', () => ({
  procurementService: { retryVendorInvoiceAccounting: (...args: any[]) => mockRetry(...args) },
}));

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: 'vendor-1' }),
  useNavigate: () => mockNavigate,
}));

const mockCanVendorDetail = vi.hoisted(() => vi.fn((_action: string) => true));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ can: mockCanVendorDetail }),
}));

// Bank Details section has its own BDD spec; stub it so this page spec stays focused.
vi.mock('../../components/vendors/VendorBankAccountsSection', () => ({
  VendorBankAccountsSection: ({ vendorId }: any) => <div data-testid="vendor-bank-section-stub" data-vendor={vendorId} />,
}));
vi.mock('../../components/vendors/VendorDocumentsSection', () => ({
  VendorDocumentsSection: ({ vendorId }: any) => <div data-testid="vendor-documents-stub" data-vendor={vendorId} />,
}));
vi.mock('../../components/vendors/VendorActivitySection', () => ({
  VendorActivitySection: ({ vendorId }: any) => <div data-testid="vendor-activity-stub" data-vendor={vendorId} />,
}));
vi.mock('../../components/common/Skeleton', () => ({
  TableSkeleton: () => <div data-testid="skeleton">Loading...</div>,
}));

const modalResult = vi.hoisted(() => ({ value: null as any }));
vi.mock('../../components/vendors/CreateInvoiceModal', () => ({
  CreateInvoiceModal: ({ isOpen, onSuccess }: any) =>
    isOpen ? <button onClick={() => onSuccess(modalResult.value)}>finish-invoice</button> : null,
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

import VendorDetailPage from './VendorDetailPage';

/** BDD: the Vendor profile shows each invoice's Accounting bill state (Pulse a4e95994). */
const vendor = (invoices: any[]) => ({
  id: 'vendor-1', name: 'Velnir', vendor_profiles: [{ classification: 'supplier' }],
  purchase_orders: [], vendor_invoices: invoices,
});

beforeEach(() => { vi.clearAllMocks(); mockCanVendorDetail.mockImplementation(() => true); modalResult.value = null; });

describe('Given a vendor with invoices', () => {
  it('When one invoice has a pending bill and one never reached Accounting / Then the Accounting column says so', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([
      { id: 'i1', invoice_number: 'INV-1', status: 'pending_verification', total_amount: 10, metadata: { accounting: { sync_status: 'synced', bill_id: 'b1', bill_status: 'pending' } } },
      { id: 'i2', invoice_number: 'INV-2', status: 'pending_verification', total_amount: 20, metadata: null },
    ]));
    render(<VendorDetailPage />);
    expect(await screen.findByText('Bill pending approval')).toBeInTheDocument();
    expect(screen.getByText('Not in Accounting')).toBeInTheDocument();
  });

  it('When an invoice is created and its bill needs details / Then a warning names what the accountant must add', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([]));
    modalResult.value = { accounting: { sync_status: 'needs_accounting_details', bill_id: 'b1', bill_number: 'INV-9', needs_accounting_details: ['tax_code'] } };
    render(<VendorDetailPage />);
    fireEvent.click(await screen.findByText('Create Invoice'));
    fireEvent.click(screen.getByText('finish-invoice'));
    expect(await screen.findByText(/Bill INV-9 was saved as a draft in Accounting → Bills\. Before approval an accountant needs to add: GST \/ tax code\./)).toBeInTheDocument();
    await waitFor(() => expect(mockGetVendorDetail).toHaveBeenCalledTimes(2));
  });
});

describe('Given an invoice whose Accounting sync failed (Pulse aaf2b5d2)', () => {
  const failed = { id: 'i7', invoice_number: 'INV-TP-007', status: 'pending_verification', total_amount: 13736, metadata: { accounting: { sync_status: 'failed', bill_id: null, error: 'Invalid internal service key' } } };

  it('When the page loads / Then a Retry action shows only for the failed invoice', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([failed, { id: 'i1', invoice_number: 'INV-1', status: 'pending_verification', total_amount: 10, metadata: { accounting: { sync_status: 'synced', bill_id: 'b1', bill_status: 'pending' } } }]));
    render(<VendorDetailPage />);
    expect(await screen.findByTestId('retry-accounting-i7')).toBeInTheDocument();
    expect(screen.queryByTestId('retry-accounting-i1')).toBeNull();
  });

  it('When Retry succeeds / Then the invoice id is retried once, a success notice shows and the vendor reloads', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([failed]));
    mockRetry.mockResolvedValue({ sync_status: 'synced', bill_id: 'b7', bill_number: 'INV-TP-007', bill_status: 'pending' });
    render(<VendorDetailPage />);
    fireEvent.click(await screen.findByTestId('retry-accounting-i7'));
    expect(await screen.findByText(/Bill INV-TP-007 is in Accounting → Bills, pending approval/)).toBeInTheDocument();
    expect(mockRetry).toHaveBeenCalledTimes(1);
    expect(mockRetry).toHaveBeenCalledWith('i7');
    await waitFor(() => expect(mockGetVendorDetail).toHaveBeenCalledTimes(2));
  });

  it('When Retry fails again on credentials / Then the notice hides the service-key detail', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([failed]));
    mockRetry.mockResolvedValue({ sync_status: 'failed', bill_id: null, error: 'Invalid internal service key' });
    render(<VendorDetailPage />);
    fireEvent.click(await screen.findByTestId('retry-accounting-i7'));
    expect(await screen.findByText(/contact your administrator/)).toBeInTheDocument();
    expect(screen.queryByText(/service key/i)).toBeNull();
  });

  it('When the Retry request itself fails / Then the generic failed notice shows, the vendor reloads and Retry is available again', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([failed]));
    mockRetry.mockRejectedValue(new Error('network down'));
    render(<VendorDetailPage />);
    fireEvent.click(await screen.findByTestId('retry-accounting-i7'));
    expect(await screen.findByText(/Accounting could not create its bill\. Retry from the invoice/)).toBeInTheDocument();
    await waitFor(() => expect(mockGetVendorDetail).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('retry-accounting-i7')).not.toBeDisabled());
  });

  it('When the user lacks vendor_invoices.create / Then no Retry action shows', async () => {
    mockCanVendorDetail.mockImplementation((a: string) => a !== 'vendor_invoices.create');
    mockGetVendorDetail.mockResolvedValue(vendor([failed]));
    render(<VendorDetailPage />);
    expect(await screen.findByText('Sync failed')).toBeInTheDocument();
    expect(screen.queryByTestId('retry-accounting-i7')).toBeNull();
  });
  it('When the failed state has last_attempt_at / Then the last attempt time shows', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([{ ...failed, metadata: { accounting: { sync_status: 'failed', bill_id: null, last_attempt_at: '2026-12-10T10:00:00Z', synced_at: '2026-12-01T00:00:00Z' } } }]));
    render(<VendorDetailPage />);
    expect(await screen.findByText('Last attempt 2026-12-10T10:00:00Z')).toBeInTheDocument();
  });

  it('When the failed state only has synced_at / Then the last attempt falls back to it', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([{ ...failed, metadata: { accounting: { sync_status: 'failed', bill_id: null, synced_at: '2026-12-01T00:00:00Z' } } }]));
    render(<VendorDetailPage />);
    expect(await screen.findByText('Last attempt 2026-12-01T00:00:00Z')).toBeInTheDocument();
  });

  it('When a sync is in progress / Then the row says Syncing, hides Retry and shows no last attempt', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([{ ...failed, metadata: { accounting: { sync_status: 'in_progress', bill_id: null, last_attempt_at: new Date().toISOString() } } }]));
    render(<VendorDetailPage />);
    expect(await screen.findByText('Syncing…')).toBeInTheDocument();
    expect(screen.queryByTestId('retry-accounting-i7')).toBeNull();
    expect(screen.queryByText(/Last attempt/)).toBeNull();
  });

  it('When a sync has been in progress for over 60s (abandoned) / Then Retry shows again', async () => {
    mockGetVendorDetail.mockResolvedValue(vendor([{ ...failed, metadata: { accounting: { sync_status: 'in_progress', bill_id: null, last_attempt_at: new Date(Date.now() - 120_000).toISOString() } } }]));
    render(<VendorDetailPage />);
    expect(await screen.findByTestId('retry-accounting-i7')).toBeInTheDocument();
  });
});
