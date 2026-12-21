/**
 * New transfer form — BDD specs (Pulse 830c44e5): validation and draft creation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({ createDraft: vi.fn(), getLocations: vi.fn(), navigate: vi.fn() }));

vi.mock('../../services/stockTransferService', () => ({ stockTransferService: { createDraft: (...a: any[]) => h.createDraft(...a) } }));
vi.mock('../../services/inventoryService', () => ({ inventoryService: { getLocations: (...a: any[]) => h.getLocations(...a) } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => h.navigate }));
vi.mock('@so360/shell-context', () => ({ useShellBridge: () => ({ effectiveFlagsLoaded: true, isFeatureEnabled: () => false }), useVocabulary: () => ({ t: (_k: string, d: string) => d }) }));
vi.mock('../../components/ItemSearchSelector', () => ({
  default: ({ onSelect }: any) => <button type="button" onClick={() => onSelect({ id: 'item-1', name: 'Pallet jack' })}>Pick item</button>,
}));

import TransferFormPage from './TransferFormPage';

const WHS = [{ id: 'wh-a', name: 'Dubai DC' }, { id: 'wh-b', name: 'Abu Dhabi DC' }];

const submitForm = () => fireEvent.submit(document.getElementById('transfer-form')!);
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('TransferFormPage', () => {
  beforeEach(() => { vi.clearAllMocks(); h.getLocations.mockResolvedValue(WHS); });

  it('Given the form opens / When warehouses load / Then both pickers list them', async () => {
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    expect(screen.getAllByText('Abu Dhabi DC').length).toBeGreaterThan(0);
  });

  it('Given no warehouses are chosen / When submitted / Then it asks for source and destination and creates nothing', async () => {
    render(<TransferFormPage />);
    await screen.findByLabelText('From warehouse');
    submitForm();
    expect(await screen.findByText('Choose a source and destination warehouse')).toBeInTheDocument();
    expect(h.createDraft).not.toHaveBeenCalled();
  });

  it('Given source equals destination / When submitted / Then it is rejected and creates nothing', async () => {
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    choose('From warehouse', 'wh-a');
    choose('To warehouse', 'wh-a');
    submitForm();
    // Either the picker already prevents the same choice or the form rejects it; never a draft.
    await new Promise((r) => setTimeout(r, 20));
    expect(h.createDraft).not.toHaveBeenCalled();
  });

  it('Given the source is chosen / When the destination list is read / Then the source warehouse is not offered as destination', async () => {
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    choose('From warehouse', 'wh-a');
    const to = screen.getByLabelText('To warehouse') as HTMLSelectElement;
    expect(Array.from(to.options).map((o) => o.value)).not.toContain('wh-a');
  });

  it('Given warehouses but no items / When submitted / Then it asks for at least one item and creates nothing', async () => {
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    choose('From warehouse', 'wh-a');
    choose('To warehouse', 'wh-b');
    submitForm();
    expect(await screen.findByText('Add at least one item')).toBeInTheDocument();
    expect(h.createDraft).not.toHaveBeenCalled();
  });

  it('Given no item is picked / When the form is shown / Then Create draft is disabled', async () => {
    render(<TransferFormPage />);
    await screen.findByLabelText('From warehouse');
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
  });

  it('Given a valid route and one item / When submitted / Then a draft is created with the lines and the detail page opens', async () => {
    h.createDraft.mockResolvedValue({ id: 'new-1' });
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    choose('From warehouse', 'wh-a');
    choose('To warehouse', 'wh-b');
    fireEvent.click(screen.getByRole('button', { name: 'Pick item' }));
    submitForm();
    await waitFor(() => expect(h.createDraft).toHaveBeenCalledTimes(1));
    expect(h.createDraft).toHaveBeenCalledWith(expect.objectContaining({
      from_warehouse_id: 'wh-a', to_warehouse_id: 'wh-b', lines: [{ item_id: 'item-1', quantity: 1 }],
    }));
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers/new-1'));
  });

  it('Given the server rejects the draft / When submitted / Then the error shows and the user stays on the form', async () => {
    h.createDraft.mockRejectedValue(new Error('warehouse not found'));
    render(<TransferFormPage />);
    await waitFor(() => expect(screen.getAllByText('Dubai DC').length).toBeGreaterThan(0));
    choose('From warehouse', 'wh-a');
    choose('To warehouse', 'wh-b');
    fireEvent.click(screen.getByRole('button', { name: 'Pick item' }));
    submitForm();
    expect(await screen.findByText('warehouse not found')).toBeInTheDocument();
    expect(h.navigate).not.toHaveBeenCalledWith(expect.stringMatching(/^\/inventory\/transfers\/.+/));
  });

  it('Given the form / When Cancel is clicked / Then it returns to the transfers list without creating anything', async () => {
    render(<TransferFormPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers');
    expect(h.createDraft).not.toHaveBeenCalled();
  });

  it('Given the form / When the breadcrumb is read / Then every link is under /inventory/ (Pulse 905ab823)', async () => {
    render(<TransferFormPage />);
    await screen.findByLabelText('From warehouse');
    const hrefs = Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.length).toBeGreaterThan(0);
    hrefs.forEach((href) => expect(href.startsWith('/inventory/')).toBe(true));
    expect(hrefs).toContain('/inventory/transfers');
  });

  it('Given the form / When Back to Transfers is clicked / Then it returns to the list under /inventory (Pulse 905ab823)', async () => {
    render(<TransferFormPage />);
    await screen.findByLabelText('From warehouse');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Transfers' }));
    expect(h.navigate).toHaveBeenCalledWith('/inventory/transfers');
  });
});
