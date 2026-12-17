/**
 * Stock count route gating — BDD specs (Pulse 192309db).
 * /stock-counts and /stock-counts/:id need the submodule:inventory:stock_count flag (5-state model)
 * AND the stockcounts.read permission; both must pass.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const h = vi.hoisted(() => ({ loaded: true, flagsLoaded: true, granted: [] as string[], state: 'enabled' as string }));

vi.mock('./pages/stock-counts/StockCountListPage', () => ({ default: () => <div data-testid="stock-count-list">StockCountList</div> }));
vi.mock('./pages/stock-counts/StockCountDetailPage', () => ({ default: () => <div data-testid="stock-count-detail">StockCountDetail</div> }));
vi.mock('./pages/ItemsPage', () => ({ default: () => <div data-testid="items-page">Items</div> }));
vi.mock('./pages/item-create/ItemCreatePage', () => ({ default: () => <div>ItemCreate</div> }));
vi.mock('./pages/ItemDetailPage', () => ({ default: () => <div>ItemDetail</div> }));
vi.mock('./pages/StockLocationsPage', () => ({ default: () => <div>StockLocations</div> }));
vi.mock('./pages/WarehouseDetailPage', () => ({ default: () => <div>WarehouseDetail</div> }));
vi.mock('./pages/StockOverviewPage', () => ({ default: () => <div>StockOverview</div> }));
vi.mock('./pages/StockMovementRegisterPage', () => ({ default: () => <div>StockMovementRegister</div> }));
vi.mock('./pages/SettingsPage', () => ({ default: () => <div>Settings</div> }));
vi.mock('./pages/settings/ProductTypeSettingsPage', () => ({ default: () => <div>ProductTypeSettings</div> }));
vi.mock('./pages/procurement/PRListPage', () => ({ default: () => <div>PRList</div> }));
vi.mock('./pages/procurement/PRDetailPage', () => ({ default: () => <div>PRDetail</div> }));
vi.mock('./pages/procurement/POListPage', () => ({ default: () => <div>POList</div> }));
vi.mock('./pages/procurement/PODetailPage', () => ({ default: () => <div>PODetail</div> }));
vi.mock('./pages/procurement/GRNListPage', () => ({ default: () => <div>GRNList</div> }));
vi.mock('./pages/procurement/GRNDetailPage', () => ({ default: () => <div>GRNDetail</div> }));
vi.mock('./pages/procurement/GRNEntryPage', () => ({ default: () => <div>GRNEntry</div> }));
vi.mock('./pages/vendors/VendorListPage', () => ({ default: () => <div data-testid="vendor-list-page">VendorList</div> }));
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
vi.mock('./pages/bulk-import/BulkImportPage', () => ({ default: () => <div>BulkImport</div> }));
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
  Route: ({ path, element }: any) => (path && path.startsWith('stock-counts') ? <div data-route={path}>{element}</div> : null),
  Navigate: ({ to }: any) => <div data-testid="navigate-to">{to}</div>,
  useLocation: () => ({ pathname: '/inventory/stock-counts' }),
  useParams: () => ({}),
  useNavigate: () => vi.fn(),
}));

vi.mock('@so360/shell-context', () => ({
  useShellBridge: () => ({
    currentOrg: { id: 'org-1' }, accessToken: 'token-123', currentTenant: { id: 'tenant-1' }, user: { id: 'user-1' },
    permissionsLoaded: h.loaded,
    effectiveFlagsLoaded: h.flagsLoaded,
    hasPermission: (c: string) => h.granted.includes(c),
    hasAnyPermission: (...codes: string[]) => codes.some((c) => h.granted.includes(c)),
    getFeatureState: (key: string) => (key === 'submodule:inventory:stock_count' ? h.state : 'enabled'),
  }),
}));

vi.mock('./services/inventoryService', () => ({ inventoryService: { setOrgId: vi.fn(), setAccessToken: vi.fn(), setTenantId: vi.fn() } }));
vi.mock('./services/procurementService', () => ({ procurementService: {} }));
vi.mock('./services/vendorService', () => ({ vendorService: { setUserId: vi.fn() } }));
vi.mock('./services/mediaService', () => ({ mediaService: { setAccessToken: vi.fn(), setTenantId: vi.fn(), setOrgId: vi.fn() } }));

import App from './App';

const DENIAL = /don\u2019t have access to this page|don't have access to this page/;

describe('App - stock count routes', () => {
  beforeEach(() => { h.loaded = true; h.flagsLoaded = true; h.granted = ['stockcounts.read']; h.state = 'enabled'; });

  it('Given the flag is enabled and the user holds stockcounts.read / When the routes render / Then the list and the count sheet are shown', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('stock-count-list').length).toBeGreaterThan(0));
    expect(screen.getAllByTestId('stock-count-detail').length).toBeGreaterThan(0);
  });

  it('Given the flag is enabled but the user lacks stockcounts.read / When the routes render / Then the access notice replaces both pages', async () => {
    h.granted = ['stock.view'];
    render(<App />);
    await waitFor(() => expect(screen.getAllByText(DENIAL).length).toBeGreaterThan(0));
    expect(screen.queryByTestId('stock-count-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stock-count-detail')).not.toBeInTheDocument();
  });

  it('Given only a different stockcounts permission / When the routes render / Then read is still required', async () => {
    h.granted = ['stockcounts.create', 'stockcounts.update', 'stockcounts.approve'];
    render(<App />);
    await waitFor(() => expect(screen.getAllByText(DENIAL).length).toBeGreaterThan(0));
    expect(screen.queryByTestId('stock-count-list')).not.toBeInTheDocument();
  });

  it('Given the flag is hidden / When the routes render / Then the user is redirected away and no page shows', async () => {
    h.state = 'hidden';
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('navigate-to').length).toBeGreaterThan(0));
    expect(screen.getAllByTestId('navigate-to').every((n) => n.textContent === '/')).toBe(true);
    expect(screen.queryByTestId('stock-count-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stock-count-detail')).not.toBeInTheDocument();
  });

  it.each(['disabled', 'locked'])('Given the flag state is %s / When the routes render / Then the count pages are withheld', async (state) => {
    h.state = state;
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('routes').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('stock-count-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stock-count-detail')).not.toBeInTheDocument();
  });

  it('Given entitlements have not resolved / When the routes render / Then nothing is denied and nothing flashes', async () => {
    h.loaded = false;
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('routes').length).toBeGreaterThan(0));
    expect(screen.queryByText(DENIAL)).not.toBeInTheDocument();
    expect(screen.queryByTestId('stock-count-list')).not.toBeInTheDocument();
  });
});
