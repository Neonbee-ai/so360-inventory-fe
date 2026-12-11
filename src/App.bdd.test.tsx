import { describe, it, expect, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock all lazy-loaded pages
vi.mock('./pages/ItemsPage', () => ({ default: () => <div data-testid="items-page">Items</div> }));
vi.mock('./pages/item-create/ItemCreatePage', () => ({ default: () => <div>ItemCreate</div> }));
vi.mock('./pages/ItemDetailPage', () => ({ default: () => <div>ItemDetail</div> }));
vi.mock('./pages/StockLocationsPage', () => ({ default: () => <div>StockLocations</div> }));
vi.mock('./pages/WarehouseDetailPage', () => ({ default: () => <div>WarehouseDetail</div> }));
vi.mock('./pages/StockOverviewPage', () => ({ default: () => <div>StockOverview</div> }));
vi.mock('./pages/SerialRegisterPage', () => ({ default: () => <div>SerialRegister</div> }));
vi.mock('./pages/StockMovementRegisterPage', () => ({ default: () => <div>StockMovementRegister</div> }));
vi.mock('./pages/SettingsPage', () => ({ default: () => <div>Settings</div> }));
vi.mock('./pages/settings/ProductTypeSettingsPage', () => ({ default: () => <div>ProductTypeSettings</div> }));
vi.mock('./pages/procurement/PRListPage', () => ({ default: () => <div data-testid="pr-list">PRList</div> }));
vi.mock('./pages/procurement/PRDetailPage', () => ({ default: () => <div>PRDetail</div> }));
vi.mock('./pages/procurement/POListPage', () => ({ default: () => <div>POList</div> }));
vi.mock('./pages/procurement/PODetailPage', () => ({ default: () => <div>PODetail</div> }));
vi.mock('./pages/procurement/GRNListPage', () => ({ default: () => <div>GRNList</div> }));
vi.mock('./pages/procurement/GRNDetailPage', () => ({ default: () => <div>GRNDetail</div> }));
vi.mock('./pages/procurement/GRNEntryPage', () => ({ default: () => <div>GRNEntry</div> }));
vi.mock('./pages/vendors/VendorListPage', () => ({ default: () => <div data-testid="vendor-list">VendorList</div> }));
vi.mock('./pages/vendors/VendorFormPage', () => ({ default: () => <div>VendorForm</div> }));
vi.mock('./pages/vendors/VendorDetailPage', () => ({ default: () => <div>VendorDetail</div> }));
vi.mock('./pages/vendors/ContractsPage', () => ({ default: () => <div>Contracts</div> }));
vi.mock('./pages/procurement/OpeningBalancePage', () => ({ default: () => <div>OpeningBalance</div> }));
vi.mock('./pages/procurement/RFQListPage', () => ({ default: () => <div>RFQList</div> }));
vi.mock('./pages/procurement/RFQDetailPage', () => ({ default: () => <div>RFQDetail</div> }));
vi.mock('./pages/procurement/RFQComparisonPage', () => ({ default: () => <div>RFQComparison</div> }));
vi.mock('./pages/procurement/QualityInspectionPage', () => ({ default: () => <div>QualityInspection</div> }));
vi.mock('./pages/procurement/VendorReturnsPage', () => ({ default: () => <div>VendorReturns</div> }));
vi.mock('./pages/procurement/ProcurementDashboardPage', () => ({ default: () => <div>ProcurementDashboard</div> }));
vi.mock('./pages/procurement/ProcurementReportsPage', () => ({ default: () => <div>ProcurementReports</div> }));
vi.mock('./pages/procurement/VendorPerformancePage', () => ({ default: () => <div>VendorPerformance</div> }));
vi.mock('./pages/procurement/SalesDemandPage', () => ({ default: () => <div>SalesDemand</div> }));
vi.mock('./pages/CategoriesPage', () => ({ default: () => <div>Categories</div> }));
vi.mock('./pages/bulk-import/BulkImportPage', () => ({ default: () => <div data-testid="bulk-import-page">BulkImport</div> }));

// Pages added by the pulse batch: stub them so the route tree renders without their services.
vi.mock('./pages/Product360Page', () => ({ default: () => null }));
vi.mock('./pages/vendors/ReviewQueuePage', () => ({ default: () => null }));
vi.mock('./pages/vendors/evidence/ComplianceQueuePage', () => ({ default: () => null }));
vi.mock('./pages/vendors/outcomes/VendorIntegrationExceptionsPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/portal/ProfileChangeRequestsPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/portal/ProfileChangeRequestDetailPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/finance/PayeeChangeApprovalsPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/finance/PayeeChangeDetailPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/quality/CorrectiveActionsListPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/quality/CorrectiveActionDetailPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/performance/VendorGovernancePage', () => ({ default: () => null }));
vi.mock('./pages/vendors/performance/ScorecardDefinitionsPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/VendorConfigurationPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ProcurementExceptionsPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/DemandCoveragePage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ConsolidationWizardPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/RFQFromDemandWizardPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/RFQAwardWizardPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/EvaluationSettingsPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ApprovalPoliciesPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ExpeditingPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ExpectedReceiptsPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/MatchWorkbenchPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/MatchCasePage', () => ({ default: () => null }));
vi.mock('./pages/procurement/SupplierPerformancePage', () => ({ default: () => null }));
vi.mock('./pages/procurement/ReconciliationPage', () => ({ default: () => null }));
vi.mock('./pages/procurement/CoverageSettingsPage', () => ({ default: () => null }));

vi.mock('./pages/transfers/TransferListPage', () => ({ default: () => null }));
vi.mock('./pages/client-inbound/ClientAsnListPage', () => ({ default: () => null }));
vi.mock('./pages/client-inbound/ClientAsnFormPage', () => ({ default: () => null }));
vi.mock('./pages/client-inbound/ClientAsnDetailPage', () => ({ default: () => null }));
vi.mock('./pages/client-inbound/ClientReceiptWizardPage', () => ({ default: () => null }));
vi.mock('./pages/client-inbound/PutawayWizardPage', () => ({ default: () => null }));
vi.mock('./pages/handling-units/HandlingUnitListPage', () => ({ default: () => null }));
vi.mock('./pages/handling-units/HandlingUnitFormPage', () => ({ default: () => null }));
vi.mock('./pages/handling-units/HandlingUnitDetailPage', () => ({ default: () => null }));
vi.mock('./pages/transfers/TransferDetailPage', () => ({ default: () => null }));
vi.mock('./pages/transfers/TransferFormPage', () => ({ default: () => null }));
vi.mock('./pages/vendors/Vendor360Page', () => ({ default: () => null }));
vi.mock('./pages/stock-counts/StockCountListPage', () => ({ default: () => null }));
vi.mock('./pages/stock-counts/StockCountDetailPage', () => ({ default: () => null }));

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  Routes: ({ children }: any) => <div data-testid="routes">{children}</div>,
  Route: ({ element }: any) => element || null,
  Navigate: ({ to }: any) => <div data-testid="navigate-to">{to}</div>,
  useLocation: () => ({ pathname: '/inventory/items' }),
  useParams: () => ({}),
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));

vi.mock('@so360/shell-context', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  useShellBridge: () => ({
    currentOrg: { id: 'org-1' },
    accessToken: 'token-123',
    currentTenant: { id: 'tenant-1' },
    user: { id: 'user-1' },
    // Entitlement surface the route-level PermissionGuard reads. These specs
    // exercise routing/feature-gating, not RBAC, so default to unrestricted.
    permissionsLoaded: true,
    hasPermission: () => true,
    hasAnyPermission: (...codes: string[]) => codes.length > 0,
  }),
}));

vi.mock('./services/inventoryService', () => ({
  inventoryService: {
    setOrgId: vi.fn(),
    setAccessToken: vi.fn(),
    setTenantId: vi.fn(),
  },
}));

vi.mock('./services/procurementService', () => ({
  procurementService: {},
}));

vi.mock('./services/vendorService', () => ({
  vendorService: {
    setUserId: vi.fn(),
  },
}));

vi.mock('./services/mediaService', () => ({
  mediaService: {
    setAccessToken: vi.fn(),
    setTenantId: vi.fn(),
    setOrgId: vi.fn(),
  },
}));

import App from './App';

describe('App', () => {
  describe('Given the Inventory MFE app is mounted with valid shell context', () => {
    it('When the app renders / Then mounts without throwing', () => {
      const { container } = render(<App />);
      expect(container).toBeInTheDocument();
    });

    it('When the app renders / Then produces a DOM root element', () => {
      const { container } = render(<App />);
      expect(container.firstChild).toBeTruthy();
    });

    it('When the app renders / Then the router outlet is present', async () => {
      render(<App />);
      await waitFor(() => expect(screen.getAllByTestId('routes').length).toBeGreaterThan(0));
    });
  });

  describe('Given the shell provides org and token', () => {
    it('When the shell bridge has currentOrg / Then the app does not show an unsynced spinner', () => {
      render(<App />);
      // MfeShellInitializer should resolve immediately because mock returns data synchronously
      expect(screen.queryByText('Connecting to shell...')).not.toBeInTheDocument();
    });
  });

  describe('Given route-level lazy pages are mocked', () => {
    it('When the items route is rendered / Then items page content is accessible', async () => {
      render(<App />);
      await waitFor(() => expect(screen.getAllByTestId('items-page').length).toBeGreaterThan(0));
    });

    it('When the vendor-list route is rendered / Then vendor list content is accessible', async () => {
      render(<App />);
      await waitFor(() => expect(screen.getAllByTestId('vendor-list').length).toBeGreaterThan(0));
    });

    it('When the PR list route is rendered / Then PR list content is accessible', async () => {
      render(<App />);
      await waitFor(() => expect(screen.getAllByTestId('pr-list').length).toBeGreaterThan(0));
    });
  });
});
