import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockList = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/handlingUnitService', async (orig) => ({
    ...(await orig<any>()),
    handlingUnitService: { list: (...a: any[]) => mockList(...a) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

import HandlingUnitListPage from './HandlingUnitListPage';

const hu = (over: Record<string, unknown> = {}) => ({
    id: 'hu-1', code: '00123456780000000011', hu_type: 'pallet', status: 'closed', warehouse_id: 'wh-1',
    bin_id: null, parent_hu_id: null, owner_customer_id: null, ...over,
});
const page = (data: unknown[]) => ({ data, total: data.length, page: 1, limit: 20 });

beforeEach(() => { vi.clearAllMocks(); mockList.mockResolvedValue(page([hu(), hu({ id: 'hu-2', code: '00123456780000000028', hu_type: 'carton' })])); });

describe('HandlingUnitListPage (W3.3, Pulse 524be24b)', () => {
    it('Given two units, When the page loads, Then both codes are listed', async () => {
        render(<HandlingUnitListPage />);
        expect(await screen.findByText('00123456780000000011')).toBeInTheDocument();
        expect(screen.getByText('00123456780000000028')).toBeInTheDocument();
    });
    it('Given no units, When the page loads, Then an empty state is shown instead of a table', async () => {
        mockList.mockResolvedValue(page([]));
        render(<HandlingUnitListPage />);
        await waitFor(() => expect(mockList).toHaveBeenCalled());
        expect(await screen.findByText(/no handling units|nothing here|no pallets|create/i)).toBeInTheDocument();
        expect(screen.queryByText('00123456780000000011')).not.toBeInTheDocument();
    });
    it('Given the server fails, When the page loads, Then the error is shown', async () => {
        mockList.mockRejectedValue(new Error('Network down'));
        render(<HandlingUnitListPage />);
        expect(await screen.findByText(/Network down/)).toBeInTheDocument();
    });
    it('Given a row, When it is clicked, Then the detail route opens for that unit under the Inventory mount (Pulse 905ab823)', async () => {
        render(<HandlingUnitListPage />);
        fireEvent.click(await screen.findByText('00123456780000000011'));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units/hu-1');
    });
    it('Given a status tab, When it is chosen, Then the list is reloaded for that status', async () => {
        render(<HandlingUnitListPage />);
        await screen.findByText('00123456780000000011');
        fireEvent.click(screen.getByRole('tab', { name: /open/i }));
        await waitFor(() => expect(mockList).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'open' })));
    });
    it('Given a create action, When it is clicked, Then the new-unit route opens under the Inventory mount (Pulse 905ab823)', async () => {
        render(<HandlingUnitListPage />);
        await screen.findByText('00123456780000000011');
        fireEvent.click(screen.getAllByRole('button', { name: /new|create|add/i })[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units/new');
    });
});
