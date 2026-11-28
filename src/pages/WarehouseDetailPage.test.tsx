import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockUseShellBridgeWD = vi.fn();
vi.mock('@so360/shell-context', () => ({
  useActivity: () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }),
  useShellBridge: (...args: any[]) => mockUseShellBridgeWD(...args),
}));

const mockGetWarehouse = vi.fn();
const mockUpdateWarehouse = vi.fn();
const mockDeleteWarehouse = vi.fn();
const mockCreateLocation = vi.fn();
const mockUpdateLocation = vi.fn();
const mockDeleteLocation = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../services/inventoryService', () => ({
  inventoryService: {
    getWarehouse: (...args: any[]) => mockGetWarehouse(...args),
    updateWarehouse: (...args: any[]) => mockUpdateWarehouse(...args),
    deleteWarehouse: (...args: any[]) => mockDeleteWarehouse(...args),
    createLocation: (...args: any[]) => mockCreateLocation(...args),
    updateLocation: (...args: any[]) => mockUpdateLocation(...args),
    deleteLocation: (...args: any[]) => mockDeleteLocation(...args),
  },
}));

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: 'wh-1' }),
  useNavigate: () => mockNavigate,
}));

const mockCanWD = vi.hoisted(() => vi.fn((_action: string) => true));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ can: mockCanWD }),
}));

import WarehouseDetailPage from './WarehouseDetailPage';

const openMore = () => { const b = screen.queryByRole('button', { name: 'More actions' }); if (b && b.getAttribute('aria-expanded') === 'false') fireEvent.click(b); };

const makeWarehouse = (overrides: any = {}) => ({
  id: 'wh-1',
  name: 'Main Warehouse',
  code: 'MW-001',
  address: '123 Main St',
  is_active: true,
  warehouse_locations: [],
  stock_balances: [],
  ...overrides,
});

const makeLocation = (overrides: any = {}) => ({
  id: 'loc-1',
  name: 'Shelf A',
  code: 'SA-1',
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockCanWD.mockImplementation((_action: string) => true);
  mockGetWarehouse.mockResolvedValue(makeWarehouse());
  mockUpdateWarehouse.mockResolvedValue({});
  mockDeleteWarehouse.mockResolvedValue({});
  mockCreateLocation.mockResolvedValue({ id: 'loc-new' });
  mockUpdateLocation.mockResolvedValue({});
  mockDeleteLocation.mockResolvedValue({});
  mockUseShellBridgeWD.mockReturnValue({
    permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, effectiveFlagsLoaded: true,
    permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, getFeatureState: () => 'enabled',
  });
});

describe('WarehouseDetailPage', () => {
  describe('Given loading state', () => {
    it('When page is loading / Then shows skeleton', () => {
      mockGetWarehouse.mockReturnValue(new Promise(() => {}));
      const { container } = render(<WarehouseDetailPage />);
      expect(container.querySelector('[data-slot="loading"]')).toBeInTheDocument();
    });
  });

  describe('Given API error with no data', () => {
    it('When fetch fails / Then shows error message', async () => {
      mockGetWarehouse.mockRejectedValue(new Error('Warehouse not found'));
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText(/Record not found/i)).toBeInTheDocument();
      });
    });
  });

  describe('Given warehouse data loads', () => {
    it('When loaded / Then shows warehouse name', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Main Warehouse')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows warehouse code', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('MW-001')).toBeInTheDocument();
      });
    });

    it('When loaded / Then shows back button with "Back to Warehouses" text', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByLabelText('Back to Warehouses')).toBeInTheDocument();
      });
    });

    it('When loaded with address / Then shows address', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('123 Main St')).toBeInTheDocument();
      });
    });

    it('When loaded with active warehouse / Then shows Operational status', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Operational')).toBeInTheDocument();
      });
    });

    it('When loaded with inactive warehouse / Then shows Inactive status', async () => {
      mockGetWarehouse.mockResolvedValue(makeWarehouse({ is_active: false }));
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Inactive')).toBeInTheDocument();
      });
    });
  });

  describe('Given storage locations', () => {
    it('When warehouse has locations / Then shows location names', async () => {
      mockGetWarehouse.mockResolvedValue(
        makeWarehouse({ warehouse_locations: [makeLocation()] })
      );
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByText('Shelf A')).toBeInTheDocument();
      });
    });

    it('When Add Location clicked / Then shows location modal', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      fireEvent.click(screen.getByText('Add Location'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('Given edit warehouse', () => {
    it('When Edit Warehouse icon button clicked / Then opens edit modal', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      // Edit button has title="Edit Warehouse"
      fireEvent.click(screen.getByTitle('Edit Warehouse'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('Given delete warehouse', () => {
    it('When Delete Warehouse icon button clicked / Then shows confirm dialog', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      openMore();
      fireEvent.click(screen.getByText('Delete warehouse'));
      await waitFor(() => {
        expect(screen.getByText(/Are you sure/i)).toBeInTheDocument();
      });
    });
  });

  describe('Given back navigation', () => {
    it('When Back to Warehouses clicked / Then navigates to locations', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      fireEvent.click(screen.getByLabelText('Back to Warehouses'));
      expect(mockNavigate).toHaveBeenCalledWith('/inventory/locations');
    });
  });

  describe('Given API getWarehouse on mount', () => {
    it('When component mounts / Then calls getWarehouse with id', async () => {
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(mockGetWarehouse).toHaveBeenCalledWith('wh-1');
      });
    });
  });

  describe('Given effectiveFlagsLoaded is false (matrix still resolving)', () => {
    it('When page renders / Then Edit and Delete warehouse buttons are not shown', async () => {
      mockUseShellBridgeWD.mockReturnValue({
        permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, effectiveFlagsLoaded: false,
        permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, getFeatureState: () => 'enabled',
      });
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      expect(screen.queryByTitle('Edit Warehouse')).not.toBeInTheDocument();
      expect(screen.queryByText('Delete warehouse')).not.toBeInTheDocument();
    });

    it('When effectiveFlagsLoaded becomes true with enabled flag / Then Edit and Delete buttons appear', async () => {
      mockUseShellBridgeWD.mockReturnValue({
        permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, effectiveFlagsLoaded: true,
        permissionsLoaded: true, hasPermission: () => true, hasAnyPermission: () => true, getFeatureState: () => 'enabled',
      });
      render(<WarehouseDetailPage />);
      await waitFor(() => {
        expect(screen.getByTitle('Edit Warehouse')).toBeInTheDocument();
        openMore();
        expect(screen.getByText('Delete warehouse')).toBeInTheDocument();
      });
    });
  });

  describe('Given RBAC gates warehouse manage actions on warehouses.create', () => {
    it('When can("warehouses.create") is denied / Then Edit/Delete Warehouse and Add Location are hidden', async () => {
      mockCanWD.mockImplementation((action: string) => action !== 'warehouses.create');
      mockGetWarehouse.mockResolvedValue(makeWarehouse({ warehouse_locations: [makeLocation()] }));
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      expect(screen.queryByTitle('Edit Warehouse')).not.toBeInTheDocument();
      expect(screen.queryByText('Delete warehouse')).not.toBeInTheDocument();
      expect(screen.queryByText('Add Location')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Edit Location')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Delete Location')).not.toBeInTheDocument();
    });

    it('When can("warehouses.create") is granted / Then Edit/Delete Warehouse and Add Location are shown', async () => {
      mockCanWD.mockImplementation((action: string) => action === 'warehouses.create');
      render(<WarehouseDetailPage />);
      await waitFor(() => expect(screen.getByText('Main Warehouse')).toBeInTheDocument());
      expect(screen.getByTitle('Edit Warehouse')).toBeInTheDocument();
      openMore();
      expect(screen.getByText('Delete warehouse')).toBeInTheDocument();
      expect(screen.getByText('Add Location')).toBeInTheDocument();
    });
  });
});
