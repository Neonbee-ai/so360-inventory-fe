import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockCreate = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/handlingUnitService', async (orig) => ({
    ...(await orig<any>()),
    handlingUnitService: { create: (...a: any[]) => mockCreate(...a) },
}));
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    loadWarehouses: vi.fn().mockResolvedValue([{ id: 'wh-1', name: 'Main' }]),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useSearchParams: () => [new URLSearchParams()] }));
vi.mock('../../components/owner/OwnerSelect', () => ({ OwnerSelect: () => <div /> }));

import HandlingUnitFormPage from './HandlingUnitFormPage';

beforeEach(() => vi.clearAllMocks());

describe('HandlingUnitFormPage (W3.3, Pulse 524be24b)', () => {
    it('Given the form, When it renders, Then type and warehouse can be chosen and a save action exists', async () => {
        render(<HandlingUnitFormPage />);
        expect(await screen.findByText(/type/i)).toBeInTheDocument();
        expect(screen.getByText(/warehouse/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /create|save/i })).toBeInTheDocument();
    });
    it('Given nothing is chosen, When the form is rendered, Then the service is not called', async () => {
        render(<HandlingUnitFormPage />);
        await screen.findByText(/type/i);
        expect(mockCreate).not.toHaveBeenCalled();
    });
    it('Given a warehouse is chosen, When the unit is created, Then its detail opens under /inventory/handling-units (Pulse 905ab823)', async () => {
        mockCreate.mockResolvedValue({ id: 'hu-new' });
        render(<HandlingUnitFormPage />);
        await screen.findByRole('option', { name: 'Main' });
        fireEvent.change(screen.getByLabelText('Warehouse'), { target: { value: 'wh-1' } });
        fireEvent.submit(document.getElementById('handling-unit-form')!);
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units/hu-new'));
    });
    it('Given the form, When Cancel is clicked, Then it returns to the list under /inventory/handling-units (Pulse 905ab823)', async () => {
        render(<HandlingUnitFormPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units');
        expect(mockCreate).not.toHaveBeenCalled();
    });
    it('Given the form, Then every breadcrumb link is under /inventory/ (Pulse 905ab823)', async () => {
        render(<HandlingUnitFormPage />);
        await screen.findByRole('option', { name: 'Main' });
        const hrefs = Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');
        expect(hrefs.length).toBeGreaterThan(0);
        hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
        expect(hrefs).toContain('/inventory/handling-units');
    });
    it('Given the form, When Back to Handling units is clicked, Then it returns to the list under /inventory (Pulse 905ab823)', async () => {
        render(<HandlingUnitFormPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Back to Handling units' }));
        expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units');
    });
});
