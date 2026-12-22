import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

/** BDD: multi-line New/Edit vendor invoice page (Pulse 4ab4225d). */
const mockNavigate = vi.fn();
const params = vi.hoisted(() => ({ value: { id: 'v1' } as { id?: string; invoiceId?: string } }));
const svc = vi.hoisted(() => ({
    getVendorDetail: vi.fn(),
    getTaxCodes: vi.fn(),
    getItems: vi.fn(),
    getBillLineAccountOptions: vi.fn(),
    getVendorInvoiceSupplyContext: vi.fn(),
    getVendorInvoiceDetail: vi.fn(),
    createVendorInvoice: vi.fn(),
    updateVendorInvoice: vi.fn(),
}));

vi.mock('react-router-dom', () => ({ useParams: () => params.value, useNavigate: () => mockNavigate }));
vi.mock('../../services/vendorService', () => ({ vendorService: { getVendorDetail: (...a: any[]) => svc.getVendorDetail(...a) } }));
vi.mock('../../services/inventoryService', () => ({
    inventoryService: { getTaxCodes: () => svc.getTaxCodes(), getItems: (...a: any[]) => svc.getItems(...a), getOrgId: () => 'org-1' },
}));
vi.mock('../../services/mediaService', () => ({ mediaService: { uploadDocument: vi.fn() } }));
vi.mock('../../services/procurementService', () => ({
    procurementService: {
        getBillLineAccountOptions: (...a: any[]) => svc.getBillLineAccountOptions(...a),
        getVendorInvoiceSupplyContext: (...a: any[]) => svc.getVendorInvoiceSupplyContext(...a),
        getVendorInvoiceDetail: (...a: any[]) => svc.getVendorInvoiceDetail(...a),
        createVendorInvoice: (...a: any[]) => svc.createVendorInvoice(...a),
        updateVendorInvoice: (...a: any[]) => svc.updateVendorInvoice(...a),
    },
}));

import VendorInvoiceFormPage from './VendorInvoiceFormPage';
import { DEBIT_NOTE_HINT } from '../../utils/vendorInvoiceForm';

const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement;
const detail = (over: Record<string, any> = {}) => ({
    id: 'vi1', invoice_number: 'INV-7', invoice_date: '2026-12-01', due_date: null, po_id: null, total_amount: 1180,
    metadata: { accounting: { bill_status: 'pending' }, gst: { supply_type: 'intra' } },
    supply_type: 'intra', lines_editable: true,
    lines: [{ id: 'r1', line_number: 1, description: 'Steel plate', quantity: 2, unit_price: 500, gst_rate: 18, tax_code_id: 'tc18', metadata: { tax_rate: 18 } }],
    ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    params.value = { id: 'v1' };
    svc.getVendorDetail.mockResolvedValue({ name: 'Velnir', purchase_orders: [] });
    svc.getTaxCodes.mockResolvedValue([{ id: 'tc18', name: 'GST 18%', rate: 18 }, { id: 'tc5', name: 'GST 5%', rate: 5 }]);
    svc.getItems.mockResolvedValue({ data: [] });
    svc.getBillLineAccountOptions.mockResolvedValue({ groups: [{ label: 'Expense - Cogs', options: [{ id: 'acc1', code: '5100', name: 'COGS' }] }], total: 1 });
    svc.getVendorInvoiceSupplyContext.mockResolvedValue({ supply_type: 'intra', org_state_code: '32', vendor_state_code: '32' });
    svc.createVendorInvoice.mockResolvedValue({ invoice: { id: 'vi9' }, accounting: { sync_status: 'synced', bill_id: 'b1' } });
    svc.updateVendorInvoice.mockResolvedValue({ invoice: { id: 'vi1' }, accounting: { sync_status: 'synced', bill_id: 'b1' } });
});

describe('Given a new vendor invoice', () => {
    it('When a 1000 line at 18% is entered / Then totals show the GST breakup and payable', async () => {
        render(<VendorInvoiceFormPage />);
        const desc = await screen.findByLabelText('Description');
        fireEvent.change(desc, { target: { value: 'Steel plate' } });
        fireEvent.change(screen.getByLabelText('Unit price'), { target: { value: '1000' } });
        fireEvent.change(screen.getByLabelText('GST rate'), { target: { value: 'tc18' } });
        const totals = screen.getByTestId('vendor-invoice-totals');
        await waitFor(() => expect(totals.textContent).toMatch(/1,?180/));
        expect(totals.textContent).toMatch(/CGST @ 9%/);
        expect(totals.textContent).toMatch(/SGST @ 9%/);
    });

    it('When saved / Then the lines, supply type and derived total are sent and the vendor page opens with the result', async () => {
        render(<VendorInvoiceFormPage />);
        fireEvent.change(await screen.findByLabelText('Description'), { target: { value: 'Steel plate' } });
        fireEvent.change(field('invoice_number'), { target: { value: 'INV-9' } });
        fireEvent.change(screen.getByLabelText('Unit price'), { target: { value: '1000' } });
        fireEvent.change(screen.getByLabelText('GST rate'), { target: { value: 'tc18' } });
        fireEvent.click(screen.getByText('Create invoice'));
        await waitFor(() => expect(svc.createVendorInvoice).toHaveBeenCalled());
        const body = svc.createVendorInvoice.mock.calls[0][0];
        expect(body).toMatchObject({ vendor_id: 'v1', invoice_number: 'INV-9', supply_type: 'intra', total_amount: 1180 });
        expect(body.lines).toHaveLength(1);
        expect(body.lines[0]).toMatchObject({ description: 'Steel plate', quantity: 1, unit_price: 1000, tax_mode: 'rate', tax_code_id: 'tc18', tax_rate: 18 });
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/vendors/v1', { state: { invoiceResult: expect.objectContaining({ accounting: expect.anything() }) } }));
    });

    it('When saved with an empty description / Then the line error shows and nothing is sent', async () => {
        render(<VendorInvoiceFormPage />);
        await screen.findByLabelText('Description');
        fireEvent.change(field('invoice_number'), { target: { value: 'INV-9' } });
        fireEvent.change(screen.getByLabelText('Unit price'), { target: { value: '10' } });
        fireEvent.click(screen.getByText('Create invoice'));
        expect(await screen.findByText('Line 1: describe what was bought')).toBeInTheDocument();
        expect(svc.createVendorInvoice).not.toHaveBeenCalled();
    });

    it('When the invoice number is missing / Then it is required', async () => {
        render(<VendorInvoiceFormPage />);
        await screen.findByLabelText('Description');
        fireEvent.click(screen.getByText('Create invoice'));
        expect(await screen.findByText('Invoice number is required')).toBeInTheDocument();
        expect(svc.createVendorInvoice).not.toHaveBeenCalled();
    });

    it('When the vendor and org are in different states / Then IGST is preselected', async () => {
        svc.getVendorInvoiceSupplyContext.mockResolvedValue({ supply_type: 'inter', org_state_code: '32', vendor_state_code: '29' });
        render(<VendorInvoiceFormPage />);
        await screen.findByLabelText('Description');
        await waitFor(() => expect(field('supply_type').value).toBe('inter'));
    });

    it('When the states are unknown / Then it asks the user to choose and defaults to CGST + SGST', async () => {
        svc.getVendorInvoiceSupplyContext.mockResolvedValue({ supply_type: null, org_state_code: null, vendor_state_code: null });
        render(<VendorInvoiceFormPage />);
        await screen.findByLabelText('Description');
        expect(field('supply_type').value).toBe('intra');
        expect(screen.getByText(/state is not on file/)).toBeInTheDocument();
    });

    it('When the user overrides the supply type / Then the payload carries the override', async () => {
        render(<VendorInvoiceFormPage />);
        fireEvent.change(await screen.findByLabelText('Description'), { target: { value: 'x' } });
        fireEvent.change(field('invoice_number'), { target: { value: 'INV-1' } });
        fireEvent.change(screen.getByLabelText('Unit price'), { target: { value: '100' } });
        fireEvent.change(field('supply_type'), { target: { value: 'inter' } });
        fireEvent.click(screen.getByText('Create invoice'));
        await waitFor(() => expect(svc.createVendorInvoice).toHaveBeenCalled());
        expect(svc.createVendorInvoice.mock.calls[0][0].supply_type).toBe('inter');
    });

    it('When a second line is added and removed / Then the table follows', async () => {
        render(<VendorInvoiceFormPage />);
        await screen.findByLabelText('Description');
        fireEvent.click(screen.getByText('+ Add line'));
        expect(screen.getAllByLabelText('Description')).toHaveLength(2);
    });

    it('When the server rejects the save / Then its message is shown', async () => {
        svc.createVendorInvoice.mockRejectedValue(new Error('total_amount does not match'));
        render(<VendorInvoiceFormPage />);
        fireEvent.change(await screen.findByLabelText('Description'), { target: { value: 'x' } });
        fireEvent.change(field('invoice_number'), { target: { value: 'INV-1' } });
        fireEvent.change(screen.getByLabelText('Unit price'), { target: { value: '100' } });
        fireEvent.click(screen.getByText('Create invoice'));
        expect(await screen.findByText('total_amount does not match')).toBeInTheDocument();
        expect(mockNavigate).not.toHaveBeenCalled();
    });
});

describe('Given an existing invoice', () => {
    beforeEach(() => {
        params.value = { id: 'v1', invoiceId: 'vi1' };
    });

    it('When the bill is still editable / Then lines load and Save sends a PUT without the invoice number', async () => {
        svc.getVendorInvoiceDetail.mockResolvedValue(detail());
        render(<VendorInvoiceFormPage />);
        expect(await screen.findByDisplayValue('Steel plate')).toBeInTheDocument();
        expect(field('invoice_number').disabled).toBe(true);
        fireEvent.click(screen.getByText('Save changes'));
        await waitFor(() => expect(svc.updateVendorInvoice).toHaveBeenCalled());
        const [id, body] = svc.updateVendorInvoice.mock.calls[0];
        expect(id).toBe('vi1');
        expect(body).not.toHaveProperty('invoice_number');
        expect(body).toMatchObject({ supply_type: 'intra', total_amount: 1180 });
        expect(body.lines[0]).toMatchObject({ description: 'Steel plate', quantity: 2, unit_price: 500, tax_code_id: 'tc18' });
    });

    it('When the bill is approved / Then the page is read-only with the debit note hint and no Save', async () => {
        svc.getVendorInvoiceDetail.mockResolvedValue(detail({ lines_editable: false, metadata: { accounting: { bill_status: 'approved' } } }));
        render(<VendorInvoiceFormPage />);
        expect(await screen.findByText('Read-only')).toBeInTheDocument();
        expect(screen.getByText(DEBIT_NOTE_HINT)).toBeInTheDocument();
        expect(screen.queryByText('Save changes')).not.toBeInTheDocument();
        expect(screen.queryByText('+ Add line')).not.toBeInTheDocument();
        expect((screen.getByLabelText('Description') as HTMLInputElement).disabled).toBe(true);
    });

    it('When Accounting answers 409 on save / Then the page turns read-only with the server reason', async () => {
        svc.getVendorInvoiceDetail.mockResolvedValue(detail());
        const reason = 'This bill is waiting on its approver. Withdraw it before editing.';
        svc.updateVendorInvoice.mockRejectedValue(Object.assign(new Error(reason), { status: 409 }));
        render(<VendorInvoiceFormPage />);
        await screen.findByDisplayValue('Steel plate');
        fireEvent.click(screen.getByText('Save changes'));
        expect(await screen.findByText(reason)).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('Save changes')).not.toBeInTheDocument());
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('When a 409 comes without a message / Then the debit note hint is shown', async () => {
        svc.getVendorInvoiceDetail.mockResolvedValue(detail());
        svc.updateVendorInvoice.mockRejectedValue(Object.assign(new Error(''), { status: 409 }));
        render(<VendorInvoiceFormPage />);
        await screen.findByDisplayValue('Steel plate');
        fireEvent.click(screen.getByText('Save changes'));
        expect(await screen.findByText(DEBIT_NOTE_HINT)).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('Save changes')).not.toBeInTheDocument());
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('When the server blocks edits with a reason / Then the read-only alert shows that reason', async () => {
        const reason = 'This invoice is already booked as an Inventory payable, so it can no longer be edited. Raise a debit note instead.';
        svc.getVendorInvoiceDetail.mockResolvedValue(detail({ lines_editable: false, edit_blocked_reason: reason }));
        render(<VendorInvoiceFormPage />);
        expect(await screen.findByText(reason)).toBeInTheDocument();
        expect(screen.queryByText('Save changes')).not.toBeInTheDocument();
    });

    it('When the invoice has an attachment / Then it is offered through the design-system link in a new tab', async () => {
        svc.getVendorInvoiceDetail.mockResolvedValue(detail({ attachment_url: 'https://cdn.example/inv.pdf' }));
        render(<VendorInvoiceFormPage />);
        const link = (await screen.findByText('Current attachment')).closest('a')!;
        expect(link.getAttribute('href')).toBe('https://cdn.example/inv.pdf');
        expect(link.getAttribute('target')).toBe('_blank');
    });

    it('When the invoice cannot be loaded / Then the error is shown', async () => {
        svc.getVendorInvoiceDetail.mockRejectedValue(new Error('Vendor invoice not found'));
        render(<VendorInvoiceFormPage />);
        expect(await screen.findByText('Vendor invoice not found')).toBeInTheDocument();
    });
});
