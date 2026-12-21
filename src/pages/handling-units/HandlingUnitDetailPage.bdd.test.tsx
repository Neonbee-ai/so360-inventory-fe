import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockGet = vi.fn();
const mockScan = vi.fn();
const mockUpdate = vi.fn();
const mockMove = vi.fn();
const mockPick = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/handlingUnitService', async (orig) => ({
    ...(await orig<any>()),
    handlingUnitService: {
        get: (...a: any[]) => mockGet(...a), scan: (...a: any[]) => mockScan(...a), update: (...a: any[]) => mockUpdate(...a),
        move: (...a: any[]) => mockMove(...a), pick: (...a: any[]) => mockPick(...a),
        pack: vi.fn(), unpack: vi.fn(), close: vi.fn(), voidUnit: vi.fn(),
    },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useParams: () => ({ id: 'hu-1' }) }));
vi.mock('../../hooks/useOwnerNames', () => ({ useOwnerNames: () => ({}) }));

import HandlingUnitDetailPage from './HandlingUnitDetailPage';

const detail = (over: Record<string, unknown> = {}) => ({
    id: 'hu-1', code: '00123456780000000011', hu_type: 'pallet', status: 'open', warehouse_id: 'wh-1', bin_id: null,
    parent_hu_id: null, owner_customer_id: null, bin_code: null, parent_code: null,
    contents: [{ id: 'c1', hu_id: 'hu-1', item_id: 'i1', batch_id: null, serial_ids: null, quantity: 12, item: { id: 'i1', sku: 'SKU-1', name: 'Widget' } }],
    children: [{ id: 'hu-2', code: '00123456780000000028', hu_type: 'carton', status: 'open', warehouse_id: 'wh-1', bin_id: null, parent_hu_id: 'hu-1', owner_customer_id: null }],
    ...over,
});

beforeEach(() => { vi.clearAllMocks(); mockGet.mockResolvedValue(detail()); });

describe('HandlingUnitDetailPage (W3.3, Pulse 524be24b)', () => {
    it('Given a pallet with contents and a nested carton, When it loads, Then code, item and child code are shown', async () => {
        render(<HandlingUnitDetailPage />);
        expect(await screen.findByText('00123456780000000011')).toBeInTheDocument();
        expect(screen.getByText('Widget')).toBeInTheDocument();
        expect(screen.getByText('00123456780000000028')).toBeInTheDocument();
    });
    it('Given the unit is in another org, When it loads, Then the not-found error is shown', async () => {
        mockGet.mockRejectedValue(new Error('Handling unit not found'));
        render(<HandlingUnitDetailPage />);
        expect(await screen.findByText(/Handling unit not found/)).toBeInTheDocument();
    });
    it('Given a scan field, When an unknown code is scanned, Then "Code not recognised." style error is shown', async () => {
        mockScan.mockRejectedValue(new Error('Code not recognised.'));
        render(<HandlingUnitDetailPage />);
        await screen.findByText('00123456780000000011');
        const field = screen.getAllByLabelText(/scan/i)[0];
        fireEvent.change(field, { target: { value: 'NOPE-1' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        expect(await screen.findByText(/not recognised/i)).toBeInTheDocument();
    });
    it('Given a scan field, When an item code is scanned, Then the scan is resolved in the unit warehouse', async () => {
        mockScan.mockResolvedValue({ kind: 'item', id: 'i1', label: 'Widget', owner_customer_id: null, data: {} });
        render(<HandlingUnitDetailPage />);
        await screen.findByText('00123456780000000011');
        const field = screen.getAllByLabelText(/scan/i)[0];
        fireEvent.change(field, { target: { value: 'SKU-1' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        await waitFor(() => expect(mockScan).toHaveBeenCalledWith('SKU-1', 'wh-1'));
    });
    it('Given nesting would create a cycle, When the server answers 422, Then the message is shown and the page stays', async () => {
        mockScan.mockResolvedValue({ kind: 'hu', id: 'hu-9', label: 'Pallet', owner_customer_id: null, data: {} });
        mockUpdate.mockRejectedValue(new Error('hu_cycle: unit cannot be nested inside itself or a descendant'));
        render(<HandlingUnitDetailPage />);
        await screen.findByText('00123456780000000011');
        const field = screen.getAllByLabelText(/scan/i)[0];
        fireEvent.change(field, { target: { value: '00999' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        expect(await screen.findByText(/cycle|itself or a descendant/i)).toBeInTheDocument();
        expect(mockNavigate).not.toHaveBeenCalled();
    });

// PageTrail renders each `to` as a real <a href>, so a bare path breaks open-in-new-tab under the Shell mount.
const trailHrefs = () => Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');

    it('Given a nested carton, When its row is clicked, Then its detail opens under the Inventory mount (Pulse 905ab823)', async () => {
        render(<HandlingUnitDetailPage />);
        fireEvent.click(await screen.findByText('00123456780000000028'));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units/hu-2');
    });
    it('Given a loaded unit, Then every breadcrumb link is under /inventory/ (Pulse 905ab823)', async () => {
        render(<HandlingUnitDetailPage />);
        await screen.findByText('00123456780000000011');
        const hrefs = trailHrefs();
        expect(hrefs.length).toBeGreaterThan(0);
        hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
        expect(hrefs).toContain('/inventory/handling-units');
    });
    it('Given a loaded unit, When Back to Handling units is clicked, Then it returns to the list under /inventory (Pulse 905ab823)', async () => {
        render(<HandlingUnitDetailPage />);
        await screen.findByText('00123456780000000011');
        fireEvent.click(screen.getByRole('button', { name: 'Back to Handling units' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units');
    });
    it('Given the unit cannot be loaded, When Back to handling units is clicked, Then it returns to the list under /inventory (Pulse 905ab823)', async () => {
        mockGet.mockRejectedValue(new Error('Handling unit not found'));
        render(<HandlingUnitDetailPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to handling units' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units');
    });
});
