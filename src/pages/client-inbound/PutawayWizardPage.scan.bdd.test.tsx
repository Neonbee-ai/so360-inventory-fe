import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mockScan = vi.fn();
const mockNavigate = vi.fn();
let flagOn = true;
vi.mock('@so360/shell-context', async (orig) => ({
    ...(await orig<any>()),
    useShellBridge: () => ({ isFeatureEnabled: (k: string) => (k === 'submodule:inventory:handling_units' ? flagOn : false) }),
}));
vi.mock('../../services/handlingUnitService', async (orig) => ({
    ...(await orig<any>()),
    handlingUnitService: { scan: (...a: any[]) => mockScan(...a) },
}));
vi.mock('../../services/clientAsnService', async (orig) => ({
    ...(await orig<any>()),
    loadWarehouses: vi.fn().mockResolvedValue([{ id: 'wh-1', name: 'Main' }]),
    loadWarehouseBins: vi.fn().mockResolvedValue([{ id: 'b1', code: 'A-01-01' }]),
    clientAsnService: { get: vi.fn(), putaway: vi.fn(), binStock: vi.fn().mockResolvedValue([]) },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useSearchParams: () => [new URLSearchParams()] }));
vi.mock('../../components/ItemSearchSelector', () => ({ default: () => <div /> }));
vi.mock('../../components/owner/OwnerSelect', () => ({ OwnerSelect: () => <div /> }));

import PutawayWizardPage from './PutawayWizardPage';

beforeEach(() => { vi.clearAllMocks(); flagOn = true; });

describe('PutawayWizardPage scan field (W3.3, Pulse 524be24b)', () => {
    it('Given the handling-units flag is on, Then a scan field is offered', async () => {
        render(<PutawayWizardPage />);
        expect(await screen.findByLabelText(/scan a pallet, item or bin/i)).toBeInTheDocument();
    });
    it('Given the handling-units flag is off, Then no scan field is rendered', async () => {
        flagOn = false;
        render(<PutawayWizardPage />);
        await waitFor(() => expect(screen.queryByLabelText(/scan/i)).not.toBeInTheDocument());
    });
    it('Given an unknown code is scanned, Then the server message is shown', async () => {
        mockScan.mockRejectedValue(new Error('Code not recognised.'));
        render(<PutawayWizardPage />);
        const field = await screen.findByLabelText(/scan a pallet, item or bin/i);
        fireEvent.change(field, { target: { value: 'NOPE' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        expect(await screen.findByText(/not recognised/i)).toBeInTheDocument();
    });
    it('Given a code is scanned, Then it is resolved through the shared scan route', async () => {
        mockScan.mockResolvedValue({ kind: 'bin', id: 'b1', label: 'A-01-01', owner_customer_id: null, data: {} });
        render(<PutawayWizardPage />);
        const field = await screen.findByLabelText(/scan a pallet, item or bin/i);
        fireEvent.change(field, { target: { value: 'A-01-01' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        await waitFor(() => expect(mockScan).toHaveBeenCalled());
        expect(mockScan.mock.calls[0][0]).toBe('A-01-01');
    });
    it('Given a handling unit code is scanned, Then its detail opens under /inventory/handling-units', async () => {
        mockScan.mockResolvedValue({ kind: 'hu', id: 'hu-7', label: '00123456780000000011', owner_customer_id: null, data: {} });
        render(<PutawayWizardPage />);
        const field = await screen.findByLabelText(/scan a pallet, item or bin/i);
        fireEvent.change(field, { target: { value: '00123456780000000011' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inventory/handling-units/hu-7'));
        expect(mockNavigate).toHaveBeenCalledTimes(1);
    });
});
