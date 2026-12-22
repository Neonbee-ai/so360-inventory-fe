import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

/** BDD: the vendor profile opens the multi-line invoice page when its flag is on, else the modal (Pulse 4ab4225d). */

const mockGetVendorDetail = vi.fn();
const mockNavigate = vi.fn();
const mockFlag = vi.hoisted(() => vi.fn((_k: string) => true));

vi.mock('../../services/vendorService', () => ({
    vendorService: { getVendorDetail: (...a: any[]) => mockGetVendorDetail(...a), deleteVendor: vi.fn(), updateVendor: vi.fn(), rateVendor: vi.fn() },
}));
vi.mock('../../services/procurementService', () => ({ procurementService: { retryVendorInvoiceAccounting: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ id: 'vendor-1' }), useNavigate: () => mockNavigate }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock('@so360/shell-context', () => ({
    useActivity: () => ({ recordActivity: async () => {} }),
    useShellBridge: () => ({ isFeatureEnabled: mockFlag }),
    useBusinessSettings: () => ({ settings: { base_currency: 'USD' } }),
}));
vi.mock('../../components/vendors/VendorBankAccountsSection', () => ({ VendorBankAccountsSection: () => null }));
vi.mock('../../components/vendors/VendorDocumentsSection', () => ({ VendorDocumentsSection: () => null }));
vi.mock('../../components/vendors/VendorActivitySection', () => ({ VendorActivitySection: () => null }));
vi.mock('../../components/vendors/CreateInvoiceModal', () => ({
    CreateInvoiceModal: ({ isOpen }: any) => (isOpen ? <div data-testid="invoice-modal" /> : null),
}));
vi.mock('../../utils/formatters', () => ({
    useInventoryFormatters: () => ({ formatDate: (d: string) => d ?? '', formatDateTime: (d: string) => d ?? '', formatCurrency: (v: number) => `$${v}` }),
}));

import VendorDetailPage from './VendorDetailPage';

const vendor = () => ({
    id: 'vendor-1', name: 'Velnir', vendor_profiles: [{ classification: 'supplier' }], purchase_orders: [],
    vendor_invoices: [{ id: 'vi1', invoice_number: 'INV-1', status: 'pending_verification', total_amount: 10, metadata: null }],
});

beforeEach(() => {
    vi.clearAllMocks();
    mockGetVendorDetail.mockResolvedValue(vendor());
    mockFlag.mockImplementation(() => true);
    window.history.replaceState(null, '');
});

describe('Given the multi-line invoice flag is on', () => {
    it('When Create Invoice is clicked / Then the invoice page opens and the modal does not', async () => {
        render(<VendorDetailPage />);
        fireEvent.click(await screen.findByText('Create Invoice'));
        expect(mockNavigate).toHaveBeenCalledWith('/vendors/vendor-1/invoices/new');
        expect(screen.queryByTestId('invoice-modal')).toBeNull();
    });

    it('When an invoice number is clicked / Then that invoice opens on the page', async () => {
        render(<VendorDetailPage />);
        fireEvent.click(await screen.findByTestId('open-invoice-vi1'));
        expect(mockNavigate).toHaveBeenCalledWith('/vendors/vendor-1/invoices/vi1');
    });

    it('When the page is reached from a saved invoice / Then the Accounting notice from the router state shows', async () => {
        window.history.replaceState({ usr: { invoiceResult: { accounting: { sync_status: 'needs_accounting_details', bill_id: 'b1', bill_number: 'INV-9', needs_accounting_details: ['tax_code'] } } } }, '');
        render(<VendorDetailPage />);
        expect(await screen.findByText(/Bill INV-9 was saved as a draft in Accounting/)).toBeInTheDocument();
    });
});

describe('Given the multi-line invoice flag is off', () => {
    beforeEach(() => mockFlag.mockImplementation((k: string) => k !== 'submodule:inventory:vendor_invoice_lines'));

    it('When Create Invoice is clicked / Then the existing modal opens and nothing navigates', async () => {
        render(<VendorDetailPage />);
        fireEvent.click(await screen.findByText('Create Invoice'));
        expect(screen.getByTestId('invoice-modal')).toBeInTheDocument();
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('When the invoice list shows / Then the invoice number is plain text, not a link', async () => {
        render(<VendorDetailPage />);
        await screen.findByText('INV-1');
        expect(screen.queryByTestId('open-invoice-vi1')).toBeNull();
    });
});
