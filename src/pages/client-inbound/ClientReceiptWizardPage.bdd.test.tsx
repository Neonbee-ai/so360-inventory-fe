import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockGet = vi.fn();
const mockReceive = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    clientAsnService: { get: (...a: any[]) => mockGet(...a), receive: (...a: any[]) => mockReceive(...a) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useParams: () => ({ id: 'asn-1' }) }));
vi.mock('../../components/ItemSearchSelector', () => ({ default: () => <div /> }));

import ClientReceiptWizardPage from './ClientReceiptWizardPage';
import { trailHrefs } from '../../test/trail';

const asn = (over: Record<string, unknown> = {}) => ({
    id: 'asn-1', asn_number: 'ASN-0001', status: 'submitted', is_cross_dock: false,
    lines: [{ id: 'l1', asn_id: 'asn-1', line_no: 1, item_id: 'i1', item: { id: 'i1', sku: 'SKU-1', name: 'Widget' }, batch_number: null, expiry_date: null, expected_qty: 10, received_qty: 0, damaged_qty: 0 }],
    ...over,
});

// The wizard has Quantities, Tracking and Review steps: advance to Review, then confirm.
const confirmReceipt = async () => {
    for (let i = 0; i < 2; i++) fireEvent.click(await screen.findByRole('button', { name: /next/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm receipt/i }));
};

// resetAllMocks so a rejecting mockReceive/mockGet cannot leak into later tests; the default ASN is re-set here.
beforeEach(() => { vi.resetAllMocks(); mockGet.mockResolvedValue(asn()); });

describe('ClientReceiptWizardPage (Pulse c0783437)', () => {
    it('Given a submitted ASN, Then good and damaged quantity inputs exist per line', async () => {
        render(<ClientReceiptWizardPage />);
        expect(await screen.findByLabelText('Good quantity for Widget')).toBeInTheDocument();
        expect(screen.getByLabelText('Damaged quantity for Widget')).toBeInTheDocument();
    });
    it('Given good quantity 10, When the receipt is submitted, Then the service gets the ASN id, a non-empty idempotency key and the line', async () => {
        mockReceive.mockResolvedValue({ replayed: false, cross_dock: { status: 'not_applicable' }, asn: asn({ status: 'received' }) });
        render(<ClientReceiptWizardPage />);
        fireEvent.change(await screen.findByLabelText('Good quantity for Widget'), { target: { value: '10' } });
        await confirmReceipt();
        await waitFor(() => expect(mockReceive).toHaveBeenCalledTimes(1));
        const [id, key, lines] = mockReceive.mock.calls[0];
        expect(id).toBe('asn-1');
        expect(String(key).length).toBeGreaterThan(0);
        expect(lines[0]).toMatchObject({ item_id: 'i1', qty_good: 10 });
    });
    it('Given the server answers 409 over-receipt, Then the error is shown and the wizard stays on the page', async () => {
        mockReceive.mockRejectedValue(new Error('line 1 expects 10 (tolerance 0 pct), cannot receive 12 more'));
        render(<ClientReceiptWizardPage />);
        fireEvent.change(await screen.findByLabelText('Good quantity for Widget'), { target: { value: '12' } });
        await confirmReceipt();
        expect(await screen.findByText(/cannot receive 12 more/)).toBeInTheDocument();
        expect(mockNavigate).not.toHaveBeenCalled();
    });
    it('Given a closed ASN, Then the wizard says only submitted or receiving ASNs can be received', async () => {
        mockGet.mockResolvedValue(asn({ status: 'closed' }));
        render(<ClientReceiptWizardPage />);
        expect(await screen.findByText(/only submitted or receiving ASNs can be received/)).toBeInTheDocument();
    });
    it('Given the ASN cannot be loaded, Then an error state offers a way back', async () => {
        mockGet.mockRejectedValue(new Error('ASN not found'));
        render(<ClientReceiptWizardPage />);
        expect(await screen.findByText(/ASN not found/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /back to client inbound/i })).toBeInTheDocument();
    });
    it('Given a received receipt, When it is confirmed, Then the ASN detail opens under the Inventory mount (Pulse 155bf15e)', async () => {
        mockReceive.mockResolvedValue({ replayed: false, cross_dock: { status: 'not_applicable' }, asn: asn({ status: 'received' }) });
        render(<ClientReceiptWizardPage />);
        fireEvent.change(await screen.findByLabelText('Good quantity for Widget'), { target: { value: '10' } });
        await confirmReceipt();
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1'));
    });
    it('Given a closed ASN (the page renders its trail), Then the breadcrumb links to exactly the client inbound list and the ASN detail under /inventory (Pulse 155bf15e)', async () => {
        mockGet.mockResolvedValue(asn({ status: 'closed' }));
        render(<ClientReceiptWizardPage />);
        await screen.findByText(/only submitted or receiving ASNs can be received/i);
        expect(trailHrefs()).toEqual(['/inventory/client-inbound', '/inventory/client-inbound/asn-1']);
    });
    it('Given the wizard, When Cancel is clicked, Then it returns to the ASN detail under the Inventory mount (Pulse 155bf15e)', async () => {
        render(<ClientReceiptWizardPage />);
        await screen.findByLabelText('Good quantity for Widget');
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1');
        expect(mockReceive).not.toHaveBeenCalled();
    });
    it('Given the ASN cannot be loaded, When Back to client inbound is clicked, Then it returns to the list under /inventory (Pulse 155bf15e)', async () => {
        mockGet.mockRejectedValue(new Error('ASN not found'));
        render(<ClientReceiptWizardPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to client inbound' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound');
    });
    it('Given a closed ASN, When Back to ASN is clicked, Then the ASN detail opens under /inventory (Pulse 155bf15e)', async () => {
        mockGet.mockResolvedValue(asn({ status: 'closed' }));
        render(<ClientReceiptWizardPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to ASN' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1');
    });
});
