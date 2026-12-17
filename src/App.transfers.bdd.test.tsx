/**
 * Transfer routes + in-transit flag — BDD specs (Pulse 830c44e5).
 * Flag off: legacy redirect to movements; flag on: the two-step pages; no stock.view: access notice.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({ state: 'enabled' as string, canView: true, flagsLoaded: true as boolean | undefined }));

vi.mock('./pages/transfers/TransferListPage', () => ({ default: () => <div data-testid="transfer-list">TransferList</div> }));
vi.mock('./pages/transfers/TransferDetailPage', () => ({ default: () => <div data-testid="transfer-detail">TransferDetail</div> }));
vi.mock('./pages/transfers/TransferFormPage', () => ({ default: () => <div data-testid="transfer-form-page">TransferForm</div> }));
vi.mock('./pages/ItemsPage', () => ({ default: () => <div>Items</div> }));
vi.mock('./pages/item-create/ItemCreatePage', () => ({ default: () => <div>ItemCreate</div> }));
vi.mock('./pages/ItemDetailPage', () => ({ default: () => <div>ItemDetail</div> }));
vi.mock('./pages/StockLocationsPage', () => ({ default: () => <div>StockLocations</div> }));
vi.mock('./pages/WarehouseDetailPage', () => ({ default: () => <div>WarehouseDetail</div> }));
vi.mock('./pages/StockOverviewPage', () => ({ default: () => <div>StockOverview</div> }));
vi.mock('./pages/StockMovementRegisterPage', () => ({ default: () => <div>StockMovementRegister</div> }));
vi.mock('./pages/SettingsPage', () => ({ default: () => <div>Settings</div> }));
vi.mock('./pages/settings/ProductTypeSettingsPage', () => ({ default: () => <div data-testid="product-type-settings">ProductTypeSettings</div> }));
vi.mock('./pages/procurement/PRListPage', () => ({ default: () => <div>PRList</div> }));
vi.mock('./pages/procurement/PRDetailPage', () => ({ default: () => <div>PRDetail</div> }));
vi.mock('./pages/procurement/POListPage', () => ({ default: () => <div>POList</div> }));
vi.mock('./pages/procurement/PODetailPage', () => ({ default: () => <div>PODetail</div> }));
vi.mock('./pages/procurement/GRNListPage', () => ({ default: () => <div>GRNList</div> }));
vi.mock('./pages/procurement/GRNDetailPage', () => ({ default: () => <div>GRNDetail</div> }));
vi.mock('./pages/procurement/GRNEntryPage', () => ({ default: () => <div>GRNEntry</div> }));
vi.mock('./pages/vendors/VendorListPage', () => ({ default: () => <div>VendorList</div> }));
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
vi.mock('./pages/SerialRegisterPage', () => ({ default: () => <div>SerialRegister</div> }));
vi.mock('./pages/CategoriesPage', () => ({ default: () => <div>Categories</div> }));
vi.mock('./pages/bulk-import/BulkImportPage', () => ({ default: () => <div data-testid="bulk-import-page">BulkImport</div> }));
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

vi.mock('react-router-dom', () => ({
  Routes: ({ children }: any) => <div data-testid="routes">{children}</div>,
  Route: ({ path, element }: any) => (path && path.startsWith('transfers') ? <div data-route={path}>{element}</div> : null),
  Navigate: ({ to }: any) => <div data-testid="navigate-to">{to}</div>,
  useLocation: () => ({ pathname: '/inventory/transfers' }),
  useParams: () => ({}),
  useNavigate: () => vi.fn(),
}));

vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    currentOrg: { id: 'org-1' }, accessToken: 'token-123', currentTenant: { id: 'tenant-1' }, user: { id: 'user-1' },
    permissionsLoaded: true,
    effectiveFlagsLoaded: h.flagsLoaded,
    hasPermission: (c: string) => (c === 'stock.view' || c === 'stock.transfer' ? h.canView : true),
    hasAnyPermission: (...codes: string[]) => codes.some((c) => (c === 'stock.view' || c === 'stock.transfer' ? h.canView : true)),
    getFeatureState: (key: string) => (key === 'submodule:inventory:transfer_in_transit' ? h.state : 'enabled'),
  }),
}));

vi.mock('./services/inventoryService', () => ({ inventoryService: { setOrgId: vi.fn(), setAccessToken: vi.fn(), setTenantId: vi.fn() } }));
vi.mock('./services/procurementService', () => ({ procurementService: {} }));
vi.mock('./services/vendorService', () => ({ vendorService: { setUserId: vi.fn() } }));
vi.mock('./services/mediaService', () => ({ mediaService: { setAccessToken: vi.fn(), setTenantId: vi.fn(), setOrgId: vi.fn() } }));

import App from './App';

describe('App — two-step transfer routes', () => {
  beforeEach(() => { h.state = 'enabled'; h.canView = true; h.flagsLoaded = true; });

  it('Given the in-transit flag is enabled / When the transfer routes render / Then list, new and detail pages are shown', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('transfer-list').length).toBeGreaterThan(0));
    expect(screen.getAllByTestId('transfer-form-page').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('transfer-detail').length).toBeGreaterThan(0);
  });

  it.each(['hidden', 'disabled', 'locked', 'read_only'])('Given the flag state is %s / When the transfer routes render / Then the legacy redirect to movements is used and no new page shows', async (state) => {
    h.state = state;
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('navigate-to').length).toBeGreaterThan(0));
    expect(screen.getAllByTestId('navigate-to').every((n) => n.textContent === '../movements?type=transfer')).toBe(true);
    expect(screen.queryByTestId('transfer-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transfer-detail')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transfer-form-page')).not.toBeInTheDocument();
  });

  it('Given flags are still loading / When the transfer routes render / Then nothing flashes (neither pages nor redirect)', async () => {
    h.flagsLoaded = false;
    render(<App />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('transfer-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('navigate-to')).not.toBeInTheDocument();
  });

  it('Given the flag is on but the user lacks stock.view / When the transfer routes render / Then an access notice shows instead of the pages', async () => {
    h.canView = false;
    render(<App />);
    await waitFor(() => expect(screen.getAllByText(/don.t have access to this page/i).length).toBeGreaterThan(0));
    expect(screen.queryByTestId('transfer-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transfer-detail')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transfer-form-page')).not.toBeInTheDocument();
  });
});
