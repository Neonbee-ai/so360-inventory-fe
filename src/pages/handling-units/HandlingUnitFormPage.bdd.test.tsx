import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

const mockCreate = vi.fn();
vi.mock('../../services/handlingUnitService', async (orig) => ({
    ...(await orig<any>()),
    handlingUnitService: { create: (...a: any[]) => mockCreate(...a) },
}));
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    loadWarehouses: vi.fn().mockResolvedValue([{ id: 'wh-1', name: 'Main' }]),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useSearchParams: () => [new URLSearchParams()] }));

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
});
