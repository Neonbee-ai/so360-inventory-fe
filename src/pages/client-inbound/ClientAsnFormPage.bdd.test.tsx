import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockCreate = vi.fn();
const mockNavigate = vi.fn();
const mockLoadWarehouses = vi.fn();
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    clientAsnService: { create: (...a: any[]) => mockCreate(...a) },
    loadWarehouses: (...a: any[]) => mockLoadWarehouses(...a),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('../../components/ItemSearchSelector', () => ({
    default: ({ onSelect }: any) => <button type="button" onClick={() => onSelect({ id: 'i1', name: 'Widget' })}>Pick item</button>,
}));
vi.mock('../../components/owner/OwnerSelect', () => ({
    OwnerSelect: ({ onChange }: any) => <button type="button" onClick={() => onChange('c1')}>Pick client</button>,
}));

import ClientAsnFormPage from './ClientAsnFormPage';
import { trailHrefs } from '../../test/trail';

const submitForm = () => fireEvent.submit(document.getElementById('client-asn-form')!);
// resetAllMocks wipes implementations too, so a rejecting mockCreate cannot leak into the next test; defaults are re-set here.
beforeEach(() => {
    vi.resetAllMocks();
    mockLoadWarehouses.mockResolvedValue([{ id: 'wh-1', name: 'Main DC' }]);
    mockCreate.mockResolvedValue({ id: 'asn-new' });
});

describe('ClientAsnFormPage navigation under the Inventory mount (Pulse 155bf15e)', () => {
    it('Given a valid ASN, When it is submitted, Then the new ASN detail opens under /inventory/client-inbound (Pulse 155bf15e)', async () => {
        mockCreate.mockResolvedValue({ id: 'asn-new' });
        render(<ClientAsnFormPage />);
        await screen.findByRole('option', { name: 'Main DC' });
        fireEvent.click(screen.getByRole('button', { name: 'Pick client' }));
        fireEvent.change(screen.getByLabelText('Receiving warehouse'), { target: { value: 'wh-1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Pick item' }));
        submitForm();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound/asn-new'));
    });
    it('Given the server rejects the ASN, When it is submitted, Then the error shows and no navigation happens (Pulse 155bf15e)', async () => {
        mockCreate.mockRejectedValue(new Error('warehouse not found'));
        render(<ClientAsnFormPage />);
        await screen.findByRole('option', { name: 'Main DC' });
        fireEvent.click(screen.getByRole('button', { name: 'Pick client' }));
        fireEvent.change(screen.getByLabelText('Receiving warehouse'), { target: { value: 'wh-1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Pick item' }));
        submitForm();
        expect(await screen.findByText('warehouse not found')).toBeInTheDocument();
        expect(mockNavigate).not.toHaveBeenCalled();
    });
    it('Given the form, When Cancel is clicked, Then it returns to the list under /inventory/client-inbound and creates nothing (Pulse 155bf15e)', async () => {
        render(<ClientAsnFormPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound');
        expect(mockCreate).not.toHaveBeenCalled();
    });
    it('Given the form, Then the breadcrumb links to exactly /inventory/client-inbound (Pulse 155bf15e)', async () => {
        render(<ClientAsnFormPage />);
        await screen.findByRole('option', { name: 'Main DC' });
        expect(trailHrefs()).toEqual(['/inventory/client-inbound']);
    });
    it('Given the form, When Back to Client inbound is clicked, Then it returns to the list under /inventory (Pulse 155bf15e)', async () => {
        render(<ClientAsnFormPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to Client inbound' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/client-inbound');
    });
});
