import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockGet = vi.fn();
const mockCancel = vi.fn();
const mockRetry = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    clientAsnService: { get: (...a: any[]) => mockGet(...a), cancel: (...a: any[]) => mockCancel(...a), retryCrossDock: (...a: any[]) => mockRetry(...a), close: vi.fn(), submit: vi.fn() },
    loadWarehouses: vi.fn().mockResolvedValue([{ id: 'wh1', name: 'Main DC' }]),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useParams: () => ({ id: 'asn-1' }) }));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => d, formatDateTime: (d: string) => d, formatNumber: (n: number) => String(n) }) }));
vi.mock('../../hooks/useOwnerNames', () => ({ useOwnerNames: () => ({ nameOf: () => 'Acme Client', names: {} }) }));

import ClientAsnDetailPage from './ClientAsnDetailPage';

const asn = (over: Record<string, unknown> = {}) => ({
    id: 'asn-1', asn_number: 'ASN-0001', owner_customer_id: 'c1', warehouse_id: 'wh1', client_reference: 'PO-77', carrier_name: null,
    expected_at: '2027-01-05', status: 'receiving', source: 'staff', is_cross_dock: false, cross_dock_ship_to: null, cross_dock_order_id: null,
    notes: null, created_at: '2027-01-01', updated_at: '2027-01-01',
    lines: [{ id: 'l1', asn_id: 'asn-1', line_no: 1, item_id: 'i1', item: { id: 'i1', sku: 'SKU-1', name: 'Widget' }, batch_number: null, expiry_date: null, expected_qty: 10, received_qty: 12, damaged_qty: 0 }],
    receipts: [],
    variance: { lines: [{ asn_line_id: 'l1', line_no: 1, item_id: 'i1', expected_qty: 10, received_qty: 12, damaged_qty: 0, variance_qty: 2, short_qty: 0, variance_kind: 'over' }], unexpected: [] },
    ...over,
});

beforeEach(() => { vi.clearAllMocks(); mockGet.mockResolvedValue(asn()); });

describe('ClientAsnDetailPage (Pulse c0783437)', () => {
    it('Given an over-received line, Then the variance badge shows the over quantity', async () => {
        render(<ClientAsnDetailPage />);
        expect(await screen.findByText(/over 2/i)).toBeInTheDocument();
    });
    it('Given a short line, Then the variance badge shows the short quantity as negative', async () => {
        mockGet.mockResolvedValue(asn({ variance: { lines: [{ asn_line_id: 'l1', line_no: 1, item_id: 'i1', expected_qty: 10, received_qty: 7, damaged_qty: 0, variance_qty: 0, short_qty: 3, variance_kind: 'short' }], unexpected: [] } }));
        render(<ClientAsnDetailPage />);
        expect(await screen.findByText(/short -3/i)).toBeInTheDocument();
    });
    it('Given a receiving ASN, Then a Receive action is offered and it opens the receipt wizard', async () => {
        render(<ClientAsnDetailPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Receive' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1/receive');
    });
    it('Given a received putaway ASN, Then Put away is offered and carries the ASN id', async () => {
        mockGet.mockResolvedValue(asn({ status: 'received' }));
        render(<ClientAsnDetailPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Put away' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/putaway?asn=asn-1');
    });
    it('Given a received cross-dock ASN, Then Put away is not offered', async () => {
        mockGet.mockResolvedValue(asn({ status: 'received', is_cross_dock: true, cross_dock_ship_to: { name: 'Shop', city: 'Dubai', country: 'AE' } }));
        render(<ClientAsnDetailPage />);
        await screen.findByText('Cross-dock');
        expect(screen.queryByRole('button', { name: 'Put away' })).not.toBeInTheDocument();
    });
    it('Given a cross-dock ASN received but with no outbound order, Then the order shows "Not created yet" and a retry is offered', async () => {
        mockGet.mockResolvedValue(asn({ status: 'received', is_cross_dock: true, cross_dock_ship_to: { name: 'Shop', city: 'Dubai', country: 'AE' } }));
        mockRetry.mockResolvedValue(asn({ status: 'received', is_cross_dock: true, cross_dock_order_id: 'o1' }));
        render(<ClientAsnDetailPage />);
        expect(await screen.findByText('Not created yet')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /retry/i }));
        await waitFor(() => expect(mockRetry).toHaveBeenCalledWith('asn-1'));
    });
    it('Given a cancelled ASN, Then no Receive action is offered', async () => {
        mockGet.mockResolvedValue(asn({ status: 'cancelled' }));
        render(<ClientAsnDetailPage />);
        await screen.findByText('ASN-0001');
        expect(screen.queryByRole('button', { name: 'Receive' })).not.toBeInTheDocument();
    });
    it('Given the ASN is not found, Then an error state is shown instead of a blank page', async () => {
        mockGet.mockRejectedValue(new Error('ASN not found'));
        render(<ClientAsnDetailPage />);
        expect(await screen.findByText(/ASN not found/i)).toBeInTheDocument();
    });
    it('Given the ASN is loading, Then a loading state is shown', () => {
        mockGet.mockReturnValue(new Promise(() => {}));
        render(<ClientAsnDetailPage />);
        expect(screen.getAllByText(/loading/i).length).toBeGreaterThan(0);
    });

// PageTrail renders each `to` as a real <a href>, so a bare path breaks open-in-new-tab under the Shell mount.
const trailHrefs = () => Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');

    it('Given a loaded ASN, Then every breadcrumb link is under /inventory/ (Pulse 155bf15e)', async () => {
        render(<ClientAsnDetailPage />);
        await screen.findByRole('button', { name: 'Receive' });
        const hrefs = trailHrefs();
        expect(hrefs.length).toBeGreaterThan(0);
        hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
        expect(hrefs).toContain('/inventory/client-inbound');
    });
    it('Given a loaded ASN, When Back to Client inbound is clicked, Then it returns to the list under /inventory (Pulse 155bf15e)', async () => {
        render(<ClientAsnDetailPage />);
        await screen.findByRole('button', { name: 'Receive' });
        fireEvent.click(screen.getByRole('button', { name: 'Back to Client inbound' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound');
    });
    it('Given the ASN cannot be loaded, When Back to client inbound is clicked, Then it returns to the list under /inventory (Pulse 155bf15e)', async () => {
        mockGet.mockRejectedValue(new Error('ASN not found'));
        render(<ClientAsnDetailPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to client inbound' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound');
    });
});
