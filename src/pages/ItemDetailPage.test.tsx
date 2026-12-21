import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import React from 'react';

const mockGetItem = vi.fn();
const mockGetLedger = vi.fn();
const mockGetSettings = vi.fn();
const mockGetLocations = vi.fn();
const mockGetTaxCodes = vi.fn();
const mockUpdateItem = vi.fn();
const mockDeleteItem = vi.fn();
const mockGetItemSalesHistory = vi.fn();
const mockGetStockAvailability = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../services/inventoryService', () => ({
  inventoryService: {
    getItem: (...args: any[]) => mockGetItem(...args),
    getLedger: (...args: any[]) => mockGetLedger(...args),
    getSettings: (...args: any[]) => mockGetSettings(...args),
    getLocations: (...args: any[]) => mockGetLocations(...args),
    getTaxCodes: (...args: any[]) => mockGetTaxCodes(...args),
    updateItem: (...args: any[]) => mockUpdateItem(...args),
    deleteItem: (...args: any[]) => mockDeleteItem(...args),
    getItemSalesHistory: (...args: any[]) => mockGetItemSalesHistory(...args),
    getStockAvailability: (...args: any[]) => mockGetStockAvailability(...args),
    createUom: vi.fn().mockResolvedValue({ id: 'uom-new' }),
    transitionLifecycle: vi.fn().mockResolvedValue({}),
    getLifecycleGates: vi.fn().mockResolvedValue({ gates: [] }),
  },
}));

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: 'item-1' }),
  useNavigate: () => mockNavigate,
}));

const mockCanItemDetail = vi.hoisted(() => vi.fn((_action: string) => true));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ can: mockCanItemDetail }),
}));

vi.mock('../components/lifecycle/LifecycleStatusPanel', () => ({
  default: ({ productStatus }: any) => (
    <div data-testid="lifecycle-panel">Status: {productStatus}</div>
  ),
}));

vi.mock('./item-create/components/TabNavigation', () => ({
  default: ({ activeTab, onTabChange }: any) => (
    <div data-testid="tab-nav" data-active={activeTab}>
      <button onClick={() => onTabChange('basic')}>Basic</button>
      <button onClick={() => onTabChange('pricing')}>Pricing</button>
    </div>
  ),
}));

vi.mock('./item-create/components/FormSection', () => ({
  default: ({ title, children }: any) => <div><h4>{title}</h4>{children}</div>,
}));

vi.mock('./item-create/tabs/BasicInfoTab', () => ({
  default: (props: any) => <div data-testid="basic-tab">Basic Tab</div>,
}));

vi.mock('./item-create/tabs/MediaTab', () => ({
  default: (props: any) => <div data-testid="media-tab">Media Tab</div>,
}));

vi.mock('./item-create/tabs/PricingTab', () => ({
  default: (props: any) => <div data-testid="pricing-tab">Pricing Tab</div>,
}));

vi.mock('./item-create/tabs/CategoryTab', () => ({
  default: (props: any) => <div data-testid="category-tab">Category Tab</div>,
}));

vi.mock('./item-create/tabs/ShippingTab', () => ({
  default: (props: any) => <div data-testid="shipping-tab">Shipping Tab</div>,
}));

vi.mock('./item-create/tabs/StockTrackingTab', () => ({
  default: (props: any) => <div data-testid="stock-tab">Stock Tracking Tab</div>,
}));

vi.mock('./item-create/tabs/AttributesTab', () => ({
  default: (props: any) => <div data-testid="attributes-tab">Attributes Tab</div>,
}));

vi.mock('../utils/formatters', () => ({
  useInventoryFormatters: () => ({
    // Date-only primitives — this factory is a CLOSED LIST, so a component that
    // adopts formatters.businessToday()/toBusinessDate() throws here otherwise.
    toBusinessDate: (d: any) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)),
    businessToday: () => '2026-09-15',
    startOfBusinessDayUtc: (d: string) => new Date(`${d}T00:00:00Z`),
    endOfBusinessDayUtcExclusive: (d: string) => new Date(`${d}T00:00:00Z`),
    formatDate: (d: string, _opts?: any) => d ?? '',
    formatDateTime: (d: string) => d ?? '',
    formatCurrency: (v: number) => `$${v}`,
    formatNumber: (n: number) => String(n),
    currency: 'USD',
    locale: 'en-US',
    timezone: 'UTC',
  }),
  useInventoryCurrencySymbol: () => '$',
}));

import ItemDetailPage from './ItemDetailPage';

const makeItem = (overrides: any = {}) => ({
  id: 'item-1',
  name: 'Premium Widget',
  sku: 'WGT-001',
  type: 'product',
  brand: 'WidgetCo',
  description: 'A premium quality widget',
  price: 99.99,
  cost: 50.00,
  is_active: true,
  image_urls: [],
  tax_class: null,
  min_stock_threshold: 10,
  reorder_level: 20,
  is_batch_tracked: false,
  is_serial_tracked: false,
  category_id: 'cat-1',
  unit_id: 'uom-1',
  units: { id: 'uom-1', name: 'Piece', abbreviation: 'PCS' },
  product_status: 'active',
  ...overrides,
});

const makeLedgerEntry = (overrides: any = {}) => ({
  id: 'mov-1',
  type: 'inbound',
  quantity: 50,
  created_at: '2024-01-15T00:00:00Z',
  warehouses: { name: 'Main Warehouse' },
  reason_code: 'PURCHASE',
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockCanItemDetail.mockImplementation((_action: string) => true);
  mockGetItem.mockResolvedValue(makeItem());
  mockGetLedger.mockResolvedValue([]);
  mockGetSettings.mockResolvedValue({ categories: [], uoms: [] });
  mockGetLocations.mockResolvedValue([]);
  mockGetTaxCodes.mockResolvedValue([]);
  mockUpdateItem.mockResolvedValue({ id: 'item-1' });
  mockDeleteItem.mockResolvedValue({});
  mockGetItemSalesHistory.mockResolvedValue({
    item_id: 'item-1',
    total_quantity_sold: 0,
    invoice_count: 0,
    recent_movements: [],
  });
  // Live balances unavailable by default: the page falls back to the ledger.
  mockGetStockAvailability.mockRejectedValue(new Error('unavailable'));
});

describe('ItemDetailPage', () => {
  describe('Given loading state', () => {
    it('When data is loading / Then shows skeleton', () => {
      mockGetItem.mockReturnValue(new Promise(() => {}));
      mockGetLedger.mockReturnValue(new Promise(() => {}));
      render(<ItemDetailPage />);
      expect(document.querySelector('[data-slot="loading"]')).toBeInTheDocument();
    });
  });

  describe('Given API error (no item)', () => {
    it('When fetch fails / Then shows error message', async () => {
      mockGetItem.mockRejectedValue(new Error('Item not found'));
      mockGetLedger.mockResolvedValue([]);
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(screen.getByText(/Back to Items/i)).toBeInTheDocument();
      });
    });
  });

  describe('Given item data loads', () => {
    it('When loaded / Then shows item name', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        // Name appears in both hero header and edit form; check at least one exists
        expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0);
      });
    });

    it('When loaded / Then shows item SKU', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(screen.getAllByText('WGT-001').length).toBeGreaterThan(0);
      });
    });

    it('When loaded / Then shows Back to Catalog button', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(screen.getByLabelText('Back to Catalog')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows Edit button', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Edit')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows lifecycle panel', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(screen.getByTestId('lifecycle-panel')).toBeInTheDocument();
      });
    });
  });

  describe('Given item with ledger entries', () => {
    it('When item has stock movements / Then displays movement type', async () => {
      mockGetLedger.mockResolvedValue([makeLedgerEntry()]);
      render(<ItemDetailPage />);
      // First wait for page to load
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      // Click the Ledger tab to show movements
      fireEvent.click(screen.getByText('Ledger'));
      await waitFor(() => {
        expect(screen.getByText(/inbound/i)).toBeInTheDocument();
      });
    });

    it('When item has stock movements / Then shows total stock count', async () => {
      mockGetLedger.mockResolvedValue([
        makeLedgerEntry({ quantity: 100 }),
        makeLedgerEntry({ id: 'mov-2', quantity: -30, type: 'outbound' }),
      ]);
      render(<ItemDetailPage />);
      await waitFor(() => {
        // totalStock = 100 + (-30) = 70
        expect(screen.getByText('70')).toBeInTheDocument();
      });
    });
  });

  // Pulse 25a99c61: STEEL-PIPE had +150 in and an order fulfilment of 10
  // stored as an outbound row with a POSITIVE quantity. The page showed "+10"
  // and Physical Stock 160. Industry behaviour (Odoo Moves Analysis / Shopify
  // inventory history): an issue to a customer reads as a negative quantity,
  // and on-hand is the live stock balance, not a sum of a paginated ledger.
  describe('Given an item whose order fulfilment is stored as an unsigned outbound row', () => {
    const steelPipeLedger = [
      makeLedgerEntry({ id: 'mov-in', type: 'inbound', movement_type: 'inbound', quantity: 150 }),
      makeLedgerEntry({
        id: 'mov-out',
        type: 'outbound',
        movement_type: 'outbound',
        quantity: 10,
        reason_code: 'order_fulfillment',
        reference_type: 'order',
      }),
    ];

    const physicalStockCard = () => screen.getByText('Physical stock').parentElement as HTMLElement;

    it('When the live stock balance total is 137 / Then Physical Stock shows 137 from the balances', async () => {
      mockGetLedger.mockResolvedValue(steelPipeLedger);
      mockGetStockAvailability.mockResolvedValue({ total: 137, reserved: 0, available: 137 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(physicalStockCard()).getByText('137')).toBeInTheDocument());
      expect(mockGetStockAvailability).toHaveBeenCalledWith('item-1');
      expect(within(physicalStockCard()).queryByText('160')).not.toBeInTheDocument();
    });

    it('When the Ledger tab is opened / Then the fulfilment row shows -10, not +10', async () => {
      mockGetLedger.mockResolvedValue(steelPipeLedger);
      mockGetStockAvailability.mockResolvedValue({ total: 137, reserved: 0, available: 137 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Ledger'));
      await waitFor(() => {
        expect(screen.getByText('-10')).toBeInTheDocument();
        expect(screen.getByText('+150')).toBeInTheDocument();
      });
      expect(screen.queryByText('+10')).not.toBeInTheDocument();
    });

    it('When the live stock balance cannot be loaded / Then Physical Stock is the signed ledger sum 140, not 160', async () => {
      mockGetLedger.mockResolvedValue(steelPipeLedger);
      mockGetStockAvailability.mockRejectedValue(new Error('inventory down'));
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(physicalStockCard()).getByText('140')).toBeInTheDocument());
      expect(within(physicalStockCard()).queryByText('160')).not.toBeInTheDocument();
    });
  });

  // Pulse 25a99c61 — Physical Stock source: live balance total, else ledger.
  describe('Given the Physical Stock card reads the live balance', () => {
    const ledger = [
      makeLedgerEntry({ id: 'mov-in', type: 'inbound', movement_type: 'inbound', quantity: 150 }),
      makeLedgerEntry({ id: 'mov-out', type: 'outbound', movement_type: 'outbound', quantity: 10 }),
    ];
    const card = () => screen.getByText('Physical stock').parentElement as HTMLElement;

    it('When the availability response uses total_quantity / Then that figure is shown', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ total_quantity: 42 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('42')).toBeInTheDocument());
    });

    it('When the live balance total is 0 / Then 0 is shown, not the ledger sum', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ total: 0 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('0')).toBeInTheDocument());
      expect(within(card()).queryByText('140')).not.toBeInTheDocument();
    });

    it('When the live balance total is negative / Then the negative figure is shown', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ total: -4 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('-4')).toBeInTheDocument());
    });

    it('When the live balance total arrives as a numeric string / Then it is shown as a number', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ total: '137' });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('137')).toBeInTheDocument());
    });

    it('When the live balance total is not numeric / Then Physical Stock falls back to the signed ledger sum', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ total: 'abc' });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('140')).toBeInTheDocument());
    });

    it('When the availability response has no total / Then Physical Stock falls back to the signed ledger sum', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue({ reserved: 3 });
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('140')).toBeInTheDocument());
    });

    it('When the availability response is empty / Then the page still renders with the ledger sum', async () => {
      mockGetLedger.mockResolvedValue(ledger);
      mockGetStockAvailability.mockResolvedValue(null);
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('140')).toBeInTheDocument());
    });

    it('When the ledger is empty and the live balance is unavailable / Then Physical Stock is 0', async () => {
      mockGetLedger.mockResolvedValue([]);
      render(<ItemDetailPage />);
      await waitFor(() => expect(within(card()).getByText('0')).toBeInTheDocument());
    });

    it('When a committed reservation row is in the ledger / Then it shows a minus sign on the Ledger tab', async () => {
      mockGetLedger.mockResolvedValue([
        makeLedgerEntry({ id: 'mov-rc', type: 'reservation_commit', movement_type: 'reservation_commit', quantity: 4 }),
      ]);
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Ledger'));
      // -4 shows on the Ledger row and in the Physical Stock card (signed sum).
      await waitFor(() => expect(screen.getAllByText('-4').length).toBeGreaterThan(0));
    });
  });

  describe('Given Edit mode', () => {
    it('When Edit button clicked / Then enters edit mode with Cancel option', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Edit'));
      await waitFor(() => {
        expect(screen.getByText('Cancel Editing')).toBeInTheDocument();
      });
    });

    it('When Cancel Editing clicked / Then returns to view mode', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Edit'));
      await waitFor(() => expect(screen.getByText('Cancel Editing')).toBeInTheDocument());
      fireEvent.click(screen.getByText('Cancel Editing'));
      await waitFor(() => {
        expect(screen.getByLabelText('Back to Catalog')).toBeInTheDocument();
      });
    });
  });

  describe('Given delete item', () => {
    it('When Delete button clicked / Then shows confirm dialog', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Delete'));
      await waitFor(() => {
        expect(screen.getByText(/archived instead/i)).toBeInTheDocument();
      });
    });
  });

  describe('Given back navigation', () => {
    it('When Back to Catalog clicked / Then navigates to items list', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByLabelText('Back to Catalog'));
      expect(mockNavigate).toHaveBeenCalledWith('/inventory/items');
    });
  });

  describe('Given API calls on mount', () => {
    it('When component mounts / Then calls getItem with id', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(mockGetItem).toHaveBeenCalledWith('item-1');
      });
    });

    it('When component mounts / Then calls getLedger with id', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(mockGetLedger).toHaveBeenCalledWith('item-1');
      });
    });

    it('When component mounts / Then loads sales history for the item', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => {
        expect(mockGetItemSalesHistory).toHaveBeenCalledWith('item-1');
      });
    });
  });

  describe('Given the Sales History tab', () => {
    it('When the tab is opened / Then shows total quantity sold and invoice count', async () => {
      mockGetItemSalesHistory.mockResolvedValue({
        item_id: 'item-1',
        total_quantity_sold: 42,
        invoice_count: 7,
        recent_movements: [
          {
            id: 'out-1',
            quantity: 5,
            reference_id: 'inv-A',
            metadata: { note: 'Order fulfillment: INV-0001' },
            created_at: '2026-01-03T00:00:00Z',
          },
        ],
      });
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Sales History'));
      await waitFor(() => {
        expect(screen.getByText('Total Quantity Sold')).toBeInTheDocument();
        expect(screen.getByText('42')).toBeInTheDocument();
        expect(screen.getByText('Invoices Used In')).toBeInTheDocument();
        expect(screen.getByText('7')).toBeInTheDocument();
        expect(screen.getByText('Order fulfillment: INV-0001')).toBeInTheDocument();
      });
    });

    it('When there are no sales / Then shows the empty state', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Sales History'));
      await waitFor(() => {
        expect(screen.getByText('No sales recorded for this item yet.')).toBeInTheDocument();
      });
    });

    it('When sales history fails to load / Then the page still renders without crashing', async () => {
      mockGetItemSalesHistory.mockRejectedValue(new Error('inventory down'));
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Sales History'));
      await waitFor(() => {
        expect(screen.getByText('No sales recorded for this item yet.')).toBeInTheDocument();
      });
    });
  });

  describe('Given RBAC gates Edit and Delete independently', () => {
    it('When can("items.update") is denied but can("items.delete") is granted / Then Edit is hidden and Delete is shown', async () => {
      mockCanItemDetail.mockImplementation((action: string) => action === 'items.delete');
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      expect(screen.queryByText('Edit')).not.toBeInTheDocument();
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });

    it('When can("items.delete") is denied but can("items.update") is granted / Then Delete is hidden and Edit is shown', async () => {
      mockCanItemDetail.mockImplementation((action: string) => action === 'items.update');
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      expect(screen.getByText('Edit')).toBeInTheDocument();
      expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    });
  });
});

describe('ItemDetailPage lazy edit tabs', () => {
  describe('Given the item opens in view mode', () => {
    it('When loaded / Then no edit-tab chunk content is mounted', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      for (const id of ['basic-tab', 'pricing-tab', 'media-tab', 'category-tab', 'stock-tab', 'shipping-tab', 'attributes-tab']) {
        expect(screen.queryByTestId(id)).not.toBeInTheDocument();
      }
    });
  });

  describe('Given the user enters edit mode', () => {
    it('When Edit is clicked / Then the default Basic tab loads behind the Suspense fallback', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Edit'));
      expect(await screen.findByTestId('basic-tab')).toBeInTheDocument();
    });

    it('When the Pricing tab is chosen / Then the lazily loaded PricingTab replaces Basic', async () => {
      render(<ItemDetailPage />);
      await waitFor(() => expect(screen.getAllByText('Premium Widget').length).toBeGreaterThan(0));
      fireEvent.click(screen.getByText('Edit'));
      await screen.findByTestId('basic-tab');
      fireEvent.click(screen.getByText('Pricing'));
      expect(await screen.findByTestId('pricing-tab')).toBeInTheDocument();
      expect(screen.queryByTestId('basic-tab')).not.toBeInTheDocument();
    });
  });
});

