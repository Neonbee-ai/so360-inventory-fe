import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockList = vi.fn();
vi.mock('../../services/clientAsnService', async (orig) => ({ ...(await orig<any>()), clientAsnService: { list: (...a: any[]) => mockList(...a) }, loadWarehouses: vi.fn().mockResolvedValue([]) }));
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => d, formatDateTime: (d: string) => d }) }));
vi.mock('../../hooks/useOwnerNames', () => ({ useOwnerNames: () => ({ nameOf: () => 'Acme Client', names: {} }) }));

import ClientAsnListPage from './ClientAsnListPage';

const row = { id: 'a1', asn_number: 'ASN-0001', owner_customer_id: 'c1', warehouse_id: 'wh1', status: 'receiving', is_cross_dock: false, expected_at: '2027-01-05', client_reference: 'PO-1' };
beforeEach(() => { vi.clearAllMocks(); });

describe('ClientAsnListPage (Pulse c0783437)', () => {
    it('Given ASNs, Then each row shows its number', async () => {
        mockList.mockResolvedValue({ data: [row], total: 1, page: 1, limit: 25, summary: { expected_today: 0, receiving: 1, with_variance: 0 } });
        render(<ClientAsnListPage />);
        expect(await screen.findByText('ASN-0001')).toBeInTheDocument();
    });
    it('Given no ASNs, Then an empty state is shown', async () => {
        mockList.mockResolvedValue({ data: [], total: 0, page: 1, limit: 25, summary: { expected_today: 0, receiving: 0, with_variance: 0 } });
        render(<ClientAsnListPage />);
        await waitFor(() => expect(mockList).toHaveBeenCalled());
        expect(await screen.findByText(/no .*asn|nothing|no client/i)).toBeInTheDocument();
    });
    it('Given the list call fails, Then an error is shown, not a blank page', async () => {
        mockList.mockRejectedValue(new Error('Server unavailable'));
        render(<ClientAsnListPage />);
        expect(await screen.findByText(/Server unavailable|could not|failed/i)).toBeInTheDocument();
    });
    it('Given the page loads, Then the first list call asks for page 1', async () => {
        mockList.mockResolvedValue({ data: [], total: 0, page: 1, limit: 25, summary: { expected_today: 0, receiving: 0, with_variance: 0 } });
        render(<ClientAsnListPage />);
        await waitFor(() => expect(mockList).toHaveBeenCalledWith(expect.objectContaining({ page: 1 })));
    });
    it('Given the list, When New ASN is clicked, Then it opens the ASN form under the Inventory mount (Pulse 155bf15e)', async () => {
        mockList.mockResolvedValue({ data: [], total: 0, page: 1, limit: 25, summary: { expected_today: 0, receiving: 0, with_variance: 0 } });
        render(<ClientAsnListPage />);
        const buttons = await screen.findAllByRole('button', { name: /New ASN/i });
        fireEvent.click(buttons[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/new');
    });
    it('Given the list is empty, When the empty-state New ASN action is clicked, Then it opens the ASN form under the Inventory mount (Pulse 155bf15e)', async () => {
        mockList.mockResolvedValue({ data: [], total: 0, page: 1, limit: 25, summary: { expected_today: 0, receiving: 0, with_variance: 0 } });
        render(<ClientAsnListPage />);
        fireEvent.click(await screen.findByTestId('empty-state-action'));
        expect(mockNavigate).toHaveBeenCalledTimes(1);
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/new');
    });
    it('Given an ASN row, When it is clicked, Then its detail opens under the Inventory mount (Pulse 155bf15e)', async () => {
        mockList.mockResolvedValue({ data: [row], total: 1, page: 1, limit: 25, summary: { expected_today: 0, receiving: 1, with_variance: 0 } });
        render(<ClientAsnListPage />);
        fireEvent.click(await screen.findByText('ASN-0001'));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/a1');
    });
});
