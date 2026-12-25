import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockCreateItem = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../../services/inventoryService', () => ({
  inventoryService: {
    getSettings: vi.fn().mockResolvedValue({ categories: [], uoms: [] }),
    getLocations: vi.fn().mockResolvedValue([]),
    getTaxCodes: vi.fn().mockResolvedValue([]),
    createItem: (...a: any[]) => mockCreateItem(...a),
    getAttributeDefinitions: vi.fn().mockResolvedValue([]),
    getNumberingSettings: vi.fn().mockResolvedValue({ sku: { enabled: true } }),
    getNextNumber: vi.fn().mockResolvedValue({ number: 'SKU-00001' }),
  },
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/inventory/items/new', search: '', hash: '' }),
}));
vi.mock('../../utils/formatters', () => ({ useInventoryCurrencySymbol: () => '$' }));
vi.mock('@so360/shell-context', () => ({
  useActivity: () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }),
  useShellBridge: () => ({ isFeatureEnabled: () => true }),
}));
vi.mock('./components/TabNavigation', () => ({
  __esModule: true,
  default: ({ onTabChange }: any) => (
    <div>{['basic', 'category', 'stock'].map((t) => <button key={t} data-testid={`tab-${t}`} onClick={() => onTabChange(t)}>{t}</button>)}</div>
  ),
}));
vi.mock('./tabs/BasicInfoTab', () => ({
  __esModule: true,
  default: ({ name, sku, unit_id, updateField }: any) => (
    <div>
      <input data-testid="item-name" value={name} onChange={(e) => updateField('name', e.target.value)} />
      <input data-testid="item-sku" value={sku} onChange={(e) => updateField('sku', e.target.value)} />
      <input data-testid="item-unit" value={unit_id} onChange={(e) => updateField('unit_id', e.target.value)} />
    </div>
  ),
}));
vi.mock('./tabs/CategoryTab', () => ({
  __esModule: true,
  default: ({ category_id, updateField }: any) => <input data-testid="item-category" value={category_id} onChange={(e) => updateField('category_id', e.target.value)} />,
}));
vi.mock('./tabs/PricingTab', () => ({ __esModule: true, default: () => <div /> }));
vi.mock('./tabs/MediaTab', () => ({ __esModule: true, default: () => <div /> }));
vi.mock('./tabs/StockTrackingTab', () => ({
  __esModule: true,
  default: ({ delivery_instruction, updateField }: any) => (
    <div>
      <button data-testid="sell-online" onClick={() => updateField('is_online_visible', true)}>sell online</button>
      <input data-testid="delivery" value={delivery_instruction} onChange={(e) => updateField('delivery_instruction', e.target.value)} />
    </div>
  ),
}));
vi.mock('./tabs/ShippingTab', () => ({ __esModule: true, default: () => <div /> }));
vi.mock('./tabs/AttributesTab', () => ({ __esModule: true, default: () => <div /> }));

import ItemCreatePage from './ItemCreatePage';

async function fillAndSave({ sellOnline, instruction }: { sellOnline: boolean; instruction: string }) {
  render(<ItemCreatePage />);
  await waitFor(() => screen.getByTestId('item-name'));
  fireEvent.change(screen.getByTestId('item-name'), { target: { value: 'Test Widget' } });
  fireEvent.change(screen.getByTestId('item-sku'), { target: { value: 'TW-001' } });
  fireEvent.change(screen.getByTestId('item-unit'), { target: { value: 'uom-1' } });
  fireEvent.click(screen.getByTestId('tab-category'));
  fireEvent.change(screen.getByTestId('item-category'), { target: { value: 'cat-1' } });
  fireEvent.click(screen.getByTestId('tab-stock'));
  if (sellOnline) fireEvent.click(screen.getByTestId('sell-online'));
  fireEvent.change(screen.getByTestId('delivery'), { target: { value: instruction } });
  fireEvent.click(screen.getByTestId('tab-basic'));
  await waitFor(() => expect(screen.getAllByText('Save Item')[0]).not.toBeDisabled());
  fireEvent.click(screen.getAllByText('Save Item')[0]);
  await waitFor(() => expect(mockCreateItem).toHaveBeenCalled());
  return mockCreateItem.mock.calls[0][0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCreateItem.mockResolvedValue({ id: 'item-new' });
});

describe('ItemCreatePage delivery instruction (Pulse f627085a)', () => {
  it('Given an online item with an instruction / When created / Then it is saved trimmed where Daily Store reads it', async () => {
    const dto = await fillAndSave({ sellOnline: true, instruction: '  Ships in 30 days ' });
    expect(dto.ecommerce).toEqual({ display: { delivery_instruction: 'Ships in 30 days' } });
  });

  it('Given a blank instruction / When created / Then nothing is sent and the store default applies', async () => {
    const dto = await fillAndSave({ sellOnline: true, instruction: '   ' });
    expect(dto).not.toHaveProperty('ecommerce');
  });

  it('Given the item is not sold online / When created / Then the instruction is not sent', async () => {
    const dto = await fillAndSave({ sellOnline: false, instruction: 'Ships in 30 days' });
    expect(dto).not.toHaveProperty('ecommerce');
  });
});
