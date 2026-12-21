/**
 * Transfer draft owner field — BDD specs (Pulse 99a2fc42).
 * The Stock owner field exists only behind submodule:inventory:client_owned_stock and sends
 * owner_customer_id on the draft for client stock.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CLIENT_A } from '../../test/ownerStockCountKit';

const h = vi.hoisted(() => ({ ownerOn: false, navigate: vi.fn() }));

vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => h.navigate }));
vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    effectiveFlagsLoaded: true,
    isFeatureEnabled: (k: string) => k === 'submodule:inventory:client_owned_stock' && h.ownerOn,
  }),
  useVocabulary: () => ({ t: (_k: string, d: string) => d }),
}));
vi.mock('../../components/ItemSearchSelector', () => ({
  default: ({ onSelect }: { onSelect: (i: { id: string; name: string }) => void }) => (
    <button type="button" onClick={() => onSelect({ id: 'item-1', name: 'Widget' })}>Pick Widget</button>
  ),
}));
vi.mock('../../services/inventoryService', () => ({
  inventoryService: { getLocations: vi.fn(), searchOwnerPartners: vi.fn(), getOwnerPartner: vi.fn() },
}));
vi.mock('../../services/stockTransferService', () => ({ stockTransferService: { createDraft: vi.fn() } }));

import TransferFormPage from './TransferFormPage';
import { inventoryService } from '../../services/inventoryService';
import { stockTransferService } from '../../services/stockTransferService';

const inv = vi.mocked(inventoryService);
const svc = vi.mocked(stockTransferService);

const fillRoute = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => expect(screen.getAllByRole('option', { name: 'Main' }).length).toBeGreaterThan(0));
  await user.selectOptions(screen.getByLabelText('From warehouse'), 'w1');
  await user.selectOptions(screen.getByLabelText('To warehouse'), 'w2');
  await user.click(screen.getByRole('button', { name: 'Pick Widget' }));
};

describe('TransferFormPage owner field', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.ownerOn = false;
    inv.getLocations.mockResolvedValue([{ id: 'w1', name: 'Main' }, { id: 'w2', name: 'Annex' }] as never);
    inv.searchOwnerPartners.mockResolvedValue([CLIENT_A]);
    inv.getOwnerPartner.mockResolvedValue(CLIENT_A);
    svc.createDraft.mockResolvedValue({ id: 't1' } as never);
  });

  it('Given the flag is off / When the form renders / Then there is no Stock owner field', async () => {
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    await screen.findByLabelText('From warehouse');
    expect(screen.queryByLabelText('Stock owner')).not.toBeInTheDocument();
  });

  it('Given the flag is off / When a draft is created / Then owner_customer_id is not sent', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    await fillRoute(user);
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(svc.createDraft).toHaveBeenCalled());
    expect(svc.createDraft.mock.calls[0][0]).not.toHaveProperty('owner_customer_id');
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers/t1');
  });

  it('Given the flag is on / When the form renders / Then the Stock owner field is offered', async () => {
    h.ownerOn = true;
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    expect(await screen.findByLabelText('Stock owner')).toBeInTheDocument();
  });

  it('Given the flag is on and a client is chosen / When a draft is created / Then owner_customer_id is sent', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    await fillRoute(user);
    await user.click(screen.getByLabelText('Stock owner'));
    await user.click(await screen.findByRole('button', { name: new RegExp(`${CLIENT_A.name} -`) }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(svc.createDraft).toHaveBeenCalledWith(expect.objectContaining({
      owner_customer_id: CLIENT_A.id, from_warehouse_id: 'w1', to_warehouse_id: 'w2',
    })));
  });

  it('Given the flag is on and Own stock is chosen / When a draft is created / Then owner_customer_id is omitted', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    await fillRoute(user);
    await user.click(screen.getByLabelText('Stock owner'));
    await user.click(await screen.findByRole('button', { name: /Own stock/ }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(svc.createDraft).toHaveBeenCalled());
    expect(svc.createDraft.mock.calls[0][0]).not.toHaveProperty('owner_customer_id');
  });

  it('Given the server rejects the draft / When a client-owned draft is created / Then the error shows and no navigation happens', async () => {
    const user = userEvent.setup();
    h.ownerOn = true;
    svc.createDraft.mockRejectedValue(new Error('Client stock not available'));
    render(<MemoryRouter><TransferFormPage /></MemoryRouter>);
    await fillRoute(user);
    await user.click(screen.getByLabelText('Stock owner'));
    await user.click(await screen.findByRole('button', { name: new RegExp(`${CLIENT_A.name} -`) }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Client stock not available')).toBeInTheDocument();
    expect(h.navigate).not.toHaveBeenCalled();
  });
});
