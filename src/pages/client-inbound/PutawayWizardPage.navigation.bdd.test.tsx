import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({ navigate: vi.fn(), search: '' as string, get: vi.fn(), putaway: vi.fn() }));

vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    loadWarehouses: vi.fn().mockResolvedValue([{ id: 'wh-1', name: 'Main' }]),
    loadWarehouseBins: vi.fn().mockResolvedValue([{ value: 'b1', label: 'A-01-01' }]),
    clientAsnService: { get: (...a: any[]) => h.get(...a), putaway: (...a: any[]) => h.putaway(...a) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => h.navigate, useSearchParams: () => [new URLSearchParams(h.search)] }));
vi.mock('../../components/ItemSearchSelector', () => ({
    default: ({ onSelect }: any) => <button type="button" onClick={() => onSelect({ id: 'i1', name: 'Widget' })}>Pick item</button>,
}));
vi.mock('../../components/owner/OwnerSelect', () => ({ OwnerSelect: () => <div /> }));

import PutawayWizardPage from './PutawayWizardPage';

const asn = {
    id: 'asn-1', asn_number: 'ASN-0001', owner_customer_id: 'c1', warehouse_id: 'wh-1', status: 'received',
    lines: [{ id: 'l1', asn_id: 'asn-1', line_no: 1, item_id: 'i1', item: { id: 'i1', sku: 'SKU-1', name: 'Widget' }, expected_qty: 5, received_qty: 5, damaged_qty: 0 }],
};

// Walks Stock -> Bins -> Confirm and presses the finish button.
const finishWizard = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByRole('option', { name: 'A-01-01' });
    fireEvent.change(await screen.findByLabelText('Bin for Widget'), { target: { value: 'b1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm putaway' }));
};

beforeEach(() => {
    vi.clearAllMocks();
    h.search = '';
    h.get.mockResolvedValue(asn);
    h.putaway.mockResolvedValue({});
});

describe('PutawayWizardPage navigation under the Inventory mount (Pulse 155bf15e)', () => {
    it('Given it was opened from an ASN, When putaway is confirmed, Then the ASN detail opens under /inventory/client-inbound (Pulse 155bf15e)', async () => {
        h.search = 'asn=asn-1';
        render(<PutawayWizardPage />);
        await screen.findByLabelText('Quantity of Widget');
        await finishWizard();
        await waitFor(() => expect(h.putaway).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1'));
    });
    it('Given it was opened from an ASN, When Cancel is clicked, Then the ASN detail opens under /inventory/client-inbound (Pulse 155bf15e)', async () => {
        h.search = 'asn=asn-1';
        render(<PutawayWizardPage />);
        await screen.findByLabelText('Quantity of Widget');
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(h.navigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-1');
        expect(h.putaway).not.toHaveBeenCalled();
    });
    it('Given it was opened without an ASN, When putaway is confirmed, Then the client inbound list opens under /inventory (Pulse 155bf15e)', async () => {
        render(<PutawayWizardPage />);
        await screen.findByRole('option', { name: 'Main' });
        fireEvent.change(screen.getByLabelText('Warehouse'), { target: { value: 'wh-1' } });
        fireEvent.click(screen.getByRole('button', { name: '+ Add line' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Pick item' }));
        await finishWizard();
        await waitFor(() => expect(h.putaway).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/inventory/client-inbound'));
    });
    it('Given it was opened without an ASN, When Cancel is clicked, Then the client inbound list opens under /inventory (Pulse 155bf15e)', async () => {
        render(<PutawayWizardPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
        expect(h.navigate).toHaveBeenCalledWith('/inventory/client-inbound');
    });
});
