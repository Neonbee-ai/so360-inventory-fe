import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';

// Lazy load pages for performance
const ItemsPage = lazy(() => import('./pages/ItemsPage'));
const ItemCreatePage = lazy(() => import('./pages/item-create/ItemCreatePage'));
const ItemDetailPage = lazy(() => import('./pages/ItemDetailPage'));
const Product360Page = lazy(() => import('./pages/Product360Page'));
const StockLocationsPage = lazy(() => import('./pages/StockLocationsPage'));
const WarehouseDetailPage = lazy(() => import('./pages/WarehouseDetailPage'));
const StockOverviewPage = lazy(() => import('./pages/StockOverviewPage'));
const StockMovementRegisterPage = lazy(() => import('./pages/StockMovementRegisterPage'));
const TransferListPage = lazy(() => import('./pages/transfers/TransferListPage'));
const ClientAsnListPage = lazy(() => import('./pages/client-inbound/ClientAsnListPage'));
const ClientAsnFormPage = lazy(() => import('./pages/client-inbound/ClientAsnFormPage'));
const ClientAsnDetailPage = lazy(() => import('./pages/client-inbound/ClientAsnDetailPage'));
const ClientReceiptWizardPage = lazy(() => import('./pages/client-inbound/ClientReceiptWizardPage'));
const PutawayWizardPage = lazy(() => import('./pages/client-inbound/PutawayWizardPage'));
const HandlingUnitListPage = lazy(() => import('./pages/handling-units/HandlingUnitListPage'));
const HandlingUnitFormPage = lazy(() => import('./pages/handling-units/HandlingUnitFormPage'));
const HandlingUnitDetailPage = lazy(() => import('./pages/handling-units/HandlingUnitDetailPage'));
const TransferDetailPage = lazy(() => import('./pages/transfers/TransferDetailPage'));
const TransferFormPage = lazy(() => import('./pages/transfers/TransferFormPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ProductTypeSettingsPage = lazy(() => import('./pages/settings/ProductTypeSettingsPage'));
const PRListPage = lazy(() => import('./pages/procurement/PRListPage'));
const PRDetailPage = lazy(() => import('./pages/procurement/PRDetailPage'));
const POListPage = lazy(() => import('./pages/procurement/POListPage'));
const PODetailPage = lazy(() => import('./pages/procurement/PODetailPage'));
const GRNListPage = lazy(() => import('./pages/procurement/GRNListPage'));
const GRNDetailPage = lazy(() => import('./pages/procurement/GRNDetailPage'));
const GRNEntryPage = lazy(() => import('./pages/procurement/GRNEntryPage'));
const Vendor360Page = lazy(() => import('./pages/vendors/Vendor360Page'));
const VendorListPage = lazy(() => import('./pages/vendors/VendorListPage'));
const VendorDetailPage = lazy(() => import('./pages/vendors/VendorDetailPage'));
const VendorFormPage = lazy(() => import('./pages/vendors/VendorFormPage'));
const VendorInvoiceFormPage = lazy(() => import('./pages/vendors/VendorInvoiceFormPage'));
const ContractsPage = lazy(() => import('./pages/vendors/ContractsPage'));
const ReviewQueuePage = lazy(() => import('./pages/vendors/ReviewQueuePage'));
const ComplianceQueuePage = lazy(() => import('./pages/vendors/evidence/ComplianceQueuePage'));
const VendorIntegrationExceptionsPage = lazy(() => import('./pages/vendors/outcomes/VendorIntegrationExceptionsPage'));
const ProfileChangeRequestsPage = lazy(() => import('./pages/vendors/portal/ProfileChangeRequestsPage'));
const ProfileChangeRequestDetailPage = lazy(() => import('./pages/vendors/portal/ProfileChangeRequestDetailPage'));
const PayeeChangeApprovalsPage = lazy(() => import('./pages/vendors/finance/PayeeChangeApprovalsPage'));
const PayeeChangeDetailPage = lazy(() => import('./pages/vendors/finance/PayeeChangeDetailPage'));
const CorrectiveActionsListPage = lazy(() => import('./pages/vendors/quality/CorrectiveActionsListPage'));
const CorrectiveActionDetailPage = lazy(() => import('./pages/vendors/quality/CorrectiveActionDetailPage'));
const VendorGovernancePage = lazy(() => import('./pages/vendors/performance/VendorGovernancePage'));
const ScorecardDefinitionsPage = lazy(() => import('./pages/vendors/performance/ScorecardDefinitionsPage'));
const VendorConfigurationPage = lazy(() => import('./pages/vendors/VendorConfigurationPage'));
const OpeningBalancePage = lazy(() => import('./pages/procurement/OpeningBalancePage'));
const RFQListPage = lazy(() => import('./pages/procurement/RFQListPage'));
const RFQDetailPage = lazy(() => import('./pages/procurement/RFQDetailPage'));
const RFQComparisonPage = lazy(() => import('./pages/procurement/RFQComparisonPage'));
const QualityInspectionPage = lazy(() => import('./pages/procurement/QualityInspectionPage'));
const VendorReturnsPage = lazy(() => import('./pages/procurement/VendorReturnsPage'));
const ProcurementDashboardPage = lazy(() => import('./pages/procurement/ProcurementDashboardPage'));
const ProcurementReportsPage = lazy(() => import('./pages/procurement/ProcurementReportsPage'));
const VendorPerformancePage = lazy(() => import('./pages/procurement/VendorPerformancePage'));
const SerialRegisterPage = lazy(() => import('./pages/SerialRegisterPage'));
const SalesDemandPage = lazy(() => import('./pages/procurement/SalesDemandPage'));
const ProcurementExceptionsPage = lazy(() => import('./pages/procurement/ProcurementExceptionsPage'));
const DemandCoveragePage = lazy(() => import('./pages/procurement/DemandCoveragePage'));
const ConsolidationWizardPage = lazy(() => import('./pages/procurement/ConsolidationWizardPage'));
const RFQFromDemandWizardPage = lazy(() => import('./pages/procurement/RFQFromDemandWizardPage'));
const RFQAwardWizardPage = lazy(() => import('./pages/procurement/RFQAwardWizardPage'));
const EvaluationSettingsPage = lazy(() => import('./pages/procurement/EvaluationSettingsPage'));
const ApprovalPoliciesPage = lazy(() => import('./pages/procurement/ApprovalPoliciesPage'));
const ExpeditingPage = lazy(() => import('./pages/procurement/ExpeditingPage'));
const ExpectedReceiptsPage = lazy(() => import('./pages/procurement/ExpectedReceiptsPage'));
const MatchWorkbenchPage = lazy(() => import('./pages/procurement/MatchWorkbenchPage'));
const MatchCasePage = lazy(() => import('./pages/procurement/MatchCasePage'));
const SupplierPerformancePage = lazy(() => import('./pages/procurement/SupplierPerformancePage'));
const ReconciliationPage = lazy(() => import('./pages/procurement/ReconciliationPage'));
const CoverageSettingsPage = lazy(() => import('./pages/procurement/CoverageSettingsPage'));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage'));
const StockCountListPage = lazy(() => import('./pages/stock-counts/StockCountListPage'));
const StockCountDetailPage = lazy(() => import('./pages/stock-counts/StockCountDetailPage'));
const BulkImportPage = lazy(() => import('./pages/bulk-import/BulkImportPage'));



import { useShellBridge } from '@so360/shell-context';
import { FeatureRoute, CombScope, Button, Skeleton } from '@so360/design-system';
import { inventoryService } from './services/inventoryService';
import { procurementService } from './services/procurementService';
import { vendorService } from './services/vendorService';
import { mediaService } from './services/mediaService';


/** Shown when a submodule is `locked` — a higher plan unlocks it. */
const UpgradeLocked = () => {
    const navigate = useNavigate();
    return (
        <div className="flex flex-col items-center justify-center min-h-64 gap-4 text-center px-4">
            <h2 className="text-lg font-bold text-fg-muted">This feature is part of a higher plan</h2>
            <p className="text-fg-subtle text-sm max-w-md">Upgrade your plan to unlock it.</p>
            <Button type="button" variant="primary" onClick={() => navigate('/org/billing')}>Upgrade plan</Button>
        </div>
    );
};

/** Shown when a submodule is `disabled` — turned off, no upgrade path. */
const FeatureUnavailable = () => (
    <div className="flex flex-col items-center justify-center min-h-64 gap-3 text-center px-4">
        <h2 className="text-lg font-bold text-fg-muted">Feature Not Available</h2>
        <p className="text-fg-subtle text-sm max-w-md">This feature is not available for your organization. Contact your administrator.</p>
    </div>
);

/**
 * Feature-gated route wrapper on the resolved 5-state model via the shared FeatureRoute:
 * enabled→render · read_only→inert · locked→upgrade prompt · disabled→unavailable panel · hidden→redirect.
 * Fail-open (enabled) while shell context is resolving.
 */
const FeatureGate = ({ flagKey, children }: { flagKey: string; children: React.ReactNode }) => {
    const shell = useShellBridge();
    const state = (shell as any)?.getFeatureState ? (shell as any).getFeatureState(flagKey) : 'enabled';
    return (
        <FeatureRoute
            state={state}
            loading={(shell?.effectiveFlagsLoaded === false)}
            hiddenFallback={<Navigate to="/" replace />}
            lockedFallback={<UpgradeLocked />}
            disabledFallback={<FeatureUnavailable />}
        >
            {children}
        </FeatureRoute>
    );
};

// Two-step transfers: render only when the in-transit flag is enabled and the user may view stock;
// otherwise the caller's fallback (the legacy movements redirect) keeps today's behaviour.
const TransitRoute = ({ fallback, children }: { fallback: React.ReactNode; children: React.ReactNode }) => {
    const shell = useShellBridge();
    const state = (shell as any)?.getFeatureState ? (shell as any).getFeatureState('submodule:inventory:transfer_in_transit') : 'hidden';
    if (shell?.effectiveFlagsLoaded === false) return null;
    if (state !== 'enabled') return <>{fallback}</>;
    return <PermissionGuard permission="stock.view">{children}</PermissionGuard>;
};

// Guards a route on the signed-in user's ROLE PERMISSIONS — the page-level
// counterpart to the plan-flag gate. A plan flag answers "is this feature in
// the plan"; this answers "may this user open it". Both must pass, so the two
// compose rather than replace one another.
//
// Fail-closed: while entitlements resolve (or with no bridge at all) the page is
// withheld rather than flashed. Denial renders an explanatory notice instead of
// a blank screen so "not allowed" is distinguishable from "broken". Codes are
// wildcard-aware via the shell bridge, matching the backend resolver exactly.
const PermissionGuard = ({ permission, children }: { permission: string | string[]; children: React.ReactNode }) => {
    const shell = useShellBridge();
    if (!shell || !shell.permissionsLoaded) return null;
    const codes = Array.isArray(permission) ? permission : [permission];
    const allowed = shell.hasAnyPermission
        ? shell.hasAnyPermission(...codes)
        : codes.some((c: string) => shell.hasPermission?.(c) ?? false);
    if (allowed) return <>{children}</>;
    return (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <h2 className="text-lg font-semibold text-fg">You don&apos;t have access to this page</h2>
            <p className="mt-2 max-w-md text-sm text-fg-subtle dark:text-fg-muted">
                Your role doesn&apos;t include permission for this page. Ask an administrator if you need it.
            </p>
        </div>
    );
};

const MfeShellInitializer = ({ children }: { children: React.ReactNode }) => {
    const shell = useShellBridge();
    const [isSynced, setIsSynced] = React.useState(false);

    React.useEffect(() => {
        if (shell?.currentOrg?.id && shell?.accessToken) {
            inventoryService.setOrgId(shell.currentOrg.id);
            inventoryService.setAccessToken(shell.accessToken);
            if (shell.currentTenant?.id) {
                inventoryService.setTenantId(shell.currentTenant.id);
            }
            mediaService.setAccessToken(shell.accessToken);
            mediaService.setTenantId(shell.currentTenant?.id || '');
            mediaService.setOrgId(shell.currentOrg?.id || '');
            // Procurement and Vendor services might need similar initialization if not shared
            (procurementService as any).accessToken = shell.accessToken;
            (vendorService as any).accessToken = shell.accessToken;
            vendorService.setUserId(shell.user?.id || '');
            setIsSynced(true);

        }
    }, [shell]);

    if (!isSynced) {
        return (
            <div role="status" aria-busy="true" aria-label="Connecting to shell">
                <Skeleton.Page announce={false} template="list" />
            </div>
        );
    }

    return <>{children}</>;
};

const Layout = ({ children }: { children: React.ReactNode }) => {
    const navigate = useNavigate();
    return (
        <CombScope module="inventory" root={{ label: 'Inventory', to: '/inventory/items' }} navigate={(to) => navigate(to)}>
        <div className="min-h-screen bg-bg text-fg selection:bg-primary/30">
            <MfeShellInitializer>
                <main className="w-full">
                    <Suspense fallback={
                        <div role="status" aria-busy="true" aria-label="Loading Inventory Module">
                            <Skeleton.Page announce={false} template="list" />
                        </div>
                    }>
                        {children}
                    </Suspense>
                </main>
            </MfeShellInitializer>
        </div>
        </CombScope>
    );
};


/** Legacy products/:id -> items/:id, keeping the real id (a literal ":id" would never resolve). */
const ProductIdRedirect = () => {
    const { id } = useParams<{ id: string }>();
    return <Navigate to={`../../items/${id ?? ''}`} replace />;
};

const ContextAwareIndex = () => {
    const location = useLocation();
    const basePath = location.pathname.split('/')[1]; // 'inventory' | 'procurement' | 'vendors'

    if (basePath === 'vendors') return <VendorListPage />;
    if (basePath === 'procurement') return <Navigate to="pr" replace />;
    return <Navigate to="items" replace />;
};

const App = () => {
    return (
        <Layout>
            <Routes>
                {/* Context-aware index route */}
                <Route path="/" element={<ContextAwareIndex />} />

                {/* ── Inventory routes (mounted at /inventory/*) ── */}
                <Route path="items" element={<PermissionGuard permission="items.read"><ItemsPage /></PermissionGuard>} />
                <Route path="items/bulk-import" element={<PermissionGuard permission="items.import"><FeatureGate flagKey="action:inventory:bulk_import"><BulkImportPage /></FeatureGate></PermissionGuard>} />
                <Route path="items/new" element={<PermissionGuard permission="items.create"><ItemCreatePage /></PermissionGuard>} />
                <Route path="items/:id" element={<PermissionGuard permission="items.read"><ItemDetailPage /></PermissionGuard>} />
                <Route path="items/:id/360" element={<PermissionGuard permission="items.read"><Product360Page /></PermissionGuard>} />
                <Route path="locations" element={<PermissionGuard permission="warehouses.read"><FeatureGate flagKey="submodule:inventory:warehouses"><StockLocationsPage /></FeatureGate></PermissionGuard>} />
                <Route path="warehouses/:id" element={<PermissionGuard permission="warehouses.read"><WarehouseDetailPage /></PermissionGuard>} />
                <Route path="overview" element={<PermissionGuard permission="stock.view"><StockOverviewPage /></PermissionGuard>} />
                <Route path="stock-counts" element={<PermissionGuard permission="stockcounts.read"><FeatureGate flagKey="submodule:inventory:stock_count"><StockCountListPage /></FeatureGate></PermissionGuard>} />
                <Route path="stock-counts/:id" element={<PermissionGuard permission="stockcounts.read"><FeatureGate flagKey="submodule:inventory:stock_count"><StockCountDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="serials" element={<PermissionGuard permission="items.read"><FeatureGate flagKey="submodule:inventory:serial_tracking"><SerialRegisterPage /></FeatureGate></PermissionGuard>} />
                <Route path="movements" element={<PermissionGuard permission="stock.view"><StockMovementRegisterPage /></PermissionGuard>} />
                {/* Legacy paths kept as redirects — notification actionUrls and
                    bookmarks still point at /adjustments and /transfers. */}
                <Route path="adjustments" element={<Navigate to="../movements?type=adjustment" replace />} />
                {/* Two-step transfers (flag submodule:inventory:transfer_in_transit). Flag off: legacy redirect. */}
                <Route path="transfers" element={<TransitRoute fallback={<Navigate to="../movements?type=transfer" replace />}><TransferListPage /></TransitRoute>} />
                <Route path="transfers/new" element={<TransitRoute fallback={<Navigate to="../movements?type=transfer" replace />}><PermissionGuard permission="stock.transfer"><TransferFormPage /></PermissionGuard></TransitRoute>} />
                <Route path="transfers/:id" element={<TransitRoute fallback={<Navigate to="../movements?type=transfer" replace />}><TransferDetailPage /></TransitRoute>} />
                {/* Client inbound (flag submodule:inventory:client_inbound): ASN, receipt, putaway, cross-dock. */}
                <Route path="client-inbound" element={<PermissionGuard permission="stock.view"><FeatureGate flagKey="submodule:inventory:client_inbound"><ClientAsnListPage /></FeatureGate></PermissionGuard>} />
                <Route path="client-inbound/new" element={<PermissionGuard permission="stock.receive"><FeatureGate flagKey="submodule:inventory:client_inbound"><ClientAsnFormPage /></FeatureGate></PermissionGuard>} />
                <Route path="client-inbound/putaway" element={<PermissionGuard permission="stock.transfer"><FeatureGate flagKey="submodule:inventory:client_inbound"><PutawayWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="client-inbound/:id" element={<PermissionGuard permission="stock.view"><FeatureGate flagKey="submodule:inventory:client_inbound"><ClientAsnDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="client-inbound/:id/receive" element={<PermissionGuard permission="stock.receive"><FeatureGate flagKey="submodule:inventory:client_inbound"><ClientReceiptWizardPage /></FeatureGate></PermissionGuard>} />
                {/* Handling units (flag submodule:inventory:handling_units): pallets and cartons, nesting, scan, put away. */}
                <Route path="handling-units" element={<PermissionGuard permission="stock.view"><FeatureGate flagKey="submodule:inventory:handling_units"><HandlingUnitListPage /></FeatureGate></PermissionGuard>} />
                <Route path="handling-units/new" element={<PermissionGuard permission="stock.receive"><FeatureGate flagKey="submodule:inventory:handling_units"><HandlingUnitFormPage /></FeatureGate></PermissionGuard>} />
                <Route path="handling-units/:id" element={<PermissionGuard permission="stock.view"><FeatureGate flagKey="submodule:inventory:handling_units"><HandlingUnitDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="settings" element={<PermissionGuard permission={['items.update', 'warehouses.update']}><SettingsPage /></PermissionGuard>} />
                <Route path="settings/coverage" element={<PermissionGuard permission="items.update"><FeatureGate flagKey="submodule:inventory:demand_coverage"><CoverageSettingsPage /></FeatureGate></PermissionGuard>} />
                <Route path="settings/evaluation" element={<PermissionGuard permission="items.update"><FeatureGate flagKey="submodule:inventory:sourcing_evaluation"><EvaluationSettingsPage /></FeatureGate></PermissionGuard>} />
                <Route path="settings/approvals" element={<PermissionGuard permission="purchase_orders.approve"><FeatureGate flagKey="action:inventory:procurement:po_approval"><ApprovalPoliciesPage /></FeatureGate></PermissionGuard>} />
                <Route path="settings/product-types" element={<PermissionGuard permission={['items.update', 'warehouses.update']}><FeatureGate flagKey="submodule:inventory:product_types"><ProductTypeSettingsPage /></FeatureGate></PermissionGuard>} />
                <Route path="categories" element={<PermissionGuard permission="categories.read"><CategoriesPage /></PermissionGuard>} />

                {/* ── Procurement routes (mounted at /procurement/*) ── */}
                <Route path="pr" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PRListPage /></FeatureGate></PermissionGuard>} />
                <Route path="pr/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PRDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="po" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><POListPage /></FeatureGate></PermissionGuard>} />
                <Route path="po/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PODetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="grn" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNListPage /></FeatureGate></PermissionGuard>} />
                <Route path="grn/new" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNEntryPage /></FeatureGate></PermissionGuard>} />
                <Route path="grn/:id" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="opening-balance" element={<PermissionGuard permission={['stock.receive', 'goods_receipts.read']}><FeatureGate flagKey="submodule:inventory:procurement"><OpeningBalancePage /></FeatureGate></PermissionGuard>} />
                <Route path="rfq" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQListPage /></FeatureGate></PermissionGuard>} />
                <Route path="rfq/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="rfq/:id/compare" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQComparisonPage /></FeatureGate></PermissionGuard>} />
                <Route path="rfq/:id/award" element={<PermissionGuard permission="purchase_orders.create"><FeatureGate flagKey="submodule:inventory:sourcing_evaluation"><RFQAwardWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="quality" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:quality"><QualityInspectionPage /></FeatureGate></PermissionGuard>} />
                <Route path="returns" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:returns"><VendorReturnsPage /></FeatureGate></PermissionGuard>} />
                <Route path="dashboard" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><ProcurementDashboardPage /></FeatureGate></PermissionGuard>} />
                <Route path="reports" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><ProcurementReportsPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendor-performance" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><VendorPerformancePage /></FeatureGate></PermissionGuard>} />
                <Route path="sales-demand" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><SalesDemandPage /></FeatureGate></PermissionGuard>} />
                <Route path="exceptions" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:demand_intake"><ProcurementExceptionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="expediting" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement_expediting"><ExpeditingPage /></FeatureGate></PermissionGuard>} />
                <Route path="expected-receipts" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement_expected_receipts"><ExpectedReceiptsPage /></FeatureGate></PermissionGuard>} />
                <Route path="match-cases" element={<PermissionGuard permission="vendor_invoices.read"><FeatureGate flagKey="submodule:inventory:procurement_match_workbench"><MatchWorkbenchPage /></FeatureGate></PermissionGuard>} />
                <Route path="match-cases/:id" element={<PermissionGuard permission="vendor_invoices.read"><FeatureGate flagKey="submodule:inventory:procurement_match_workbench"><MatchCasePage /></FeatureGate></PermissionGuard>} />
                <Route path="supplier-performance" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:supplier_performance_v2"><SupplierPerformancePage /></FeatureGate></PermissionGuard>} />
                <Route path="reconciliation" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement_reconciliation"><ReconciliationPage /></FeatureGate></PermissionGuard>} />
                <Route path="coverage" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:demand_coverage"><DemandCoveragePage /></FeatureGate></PermissionGuard>} />
                <Route path="coverage/create-rfq" element={<PermissionGuard permission="purchase_orders.create"><FeatureGate flagKey="submodule:inventory:sourcing"><RFQFromDemandWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="coverage/consolidate" element={<PermissionGuard permission="purchase_orders.update"><FeatureGate flagKey="submodule:inventory:demand_coverage"><ConsolidationWizardPage /></FeatureGate></PermissionGuard>} />

                {/* ── Vendor routes (mounted at /vendors/*) ── */}
                <Route path="contracts" element={<PermissionGuard permission="suppliers.read"><ContractsPage /></PermissionGuard>} />
                {/* Vendor Master form (Pulse 3fc12200) — declared before ":id" so "new" is not read as an id. */}
                <Route path="configuration" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_integration_health"><VendorConfigurationPage /></FeatureGate></PermissionGuard>} />
                <Route path="compliance-queue" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_compliance_automation"><ComplianceQueuePage /></FeatureGate></PermissionGuard>} />
                <Route path="governance" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_governance_analytics"><VendorGovernancePage /></FeatureGate></PermissionGuard>} />
                <Route path="scorecards" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_scorecards"><ScorecardDefinitionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="integration-exceptions" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_outcome_facts"><VendorIntegrationExceptionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="corrective-actions" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_corrective_actions"><CorrectiveActionsListPage /></FeatureGate></PermissionGuard>} />
                <Route path="corrective-actions/:id" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_corrective_actions"><CorrectiveActionDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="review-queue" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_lifecycle"><ReviewQueuePage /></FeatureGate></PermissionGuard>} />
                <Route path="new" element={<PermissionGuard permission="suppliers.create"><FeatureGate flagKey="submodule:inventory:vendor_master"><VendorFormPage /></FeatureGate></PermissionGuard>} />
                <Route path=":id/edit" element={<PermissionGuard permission="suppliers.update"><FeatureGate flagKey="submodule:inventory:vendor_master"><VendorFormPage /></FeatureGate></PermissionGuard>} />
                {/* Multi-line vendor invoice page (Pulse 4ab4225d); replaces the Create Invoice modal when the flag is on. */}
                <Route path=":id/invoices/new" element={<PermissionGuard permission="vendor_invoices.create"><FeatureGate flagKey="submodule:inventory:vendor_invoice_lines"><VendorInvoiceFormPage /></FeatureGate></PermissionGuard>} />
                <Route path=":id/invoices/:invoiceId" element={<PermissionGuard permission="vendor_invoices.read"><FeatureGate flagKey="submodule:inventory:vendor_invoice_lines"><VendorInvoiceFormPage /></FeatureGate></PermissionGuard>} />
                <Route path=":id" element={<PermissionGuard permission="suppliers.read"><VendorDetailPage /></PermissionGuard>} />

                {/* ── Backward-compat: old /inventory/procurement/... and /inventory/vendors/... ── */}
                <Route path="procurement/pr" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PRListPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/pr/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PRDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/po" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><POListPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/po/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement"><PODetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/grn" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNListPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/grn/new" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNEntryPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/grn/:id" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement"><GRNDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/opening-balance" element={<PermissionGuard permission={['stock.receive', 'goods_receipts.read']}><FeatureGate flagKey="submodule:inventory:procurement"><OpeningBalancePage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/rfq" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQListPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/rfq/:id" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/rfq/:id/compare" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:rfq"><RFQComparisonPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/rfq/:id/award" element={<PermissionGuard permission="purchase_orders.create"><FeatureGate flagKey="submodule:inventory:sourcing_evaluation"><RFQAwardWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/quality" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:quality"><QualityInspectionPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/returns" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:returns"><VendorReturnsPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/dashboard" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><ProcurementDashboardPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/reports" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><ProcurementReportsPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/vendor-performance" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><VendorPerformancePage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/sales-demand" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:procurement"><SalesDemandPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/exceptions" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:demand_intake"><ProcurementExceptionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/expediting" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement_expediting"><ExpeditingPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/expected-receipts" element={<PermissionGuard permission="goods_receipts.read"><FeatureGate flagKey="submodule:inventory:procurement_expected_receipts"><ExpectedReceiptsPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/match-cases" element={<PermissionGuard permission="vendor_invoices.read"><FeatureGate flagKey="submodule:inventory:procurement_match_workbench"><MatchWorkbenchPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/match-cases/:id" element={<PermissionGuard permission="vendor_invoices.read"><FeatureGate flagKey="submodule:inventory:procurement_match_workbench"><MatchCasePage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/supplier-performance" element={<PermissionGuard permission="procurement_analytics.read"><FeatureGate flagKey="submodule:inventory:supplier_performance_v2"><SupplierPerformancePage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/reconciliation" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:procurement_reconciliation"><ReconciliationPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/coverage" element={<PermissionGuard permission="purchase_orders.read"><FeatureGate flagKey="submodule:inventory:demand_coverage"><DemandCoveragePage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/coverage/create-rfq" element={<PermissionGuard permission="purchase_orders.create"><FeatureGate flagKey="submodule:inventory:sourcing"><RFQFromDemandWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="procurement/coverage/consolidate" element={<PermissionGuard permission="purchase_orders.update"><FeatureGate flagKey="submodule:inventory:demand_coverage"><ConsolidationWizardPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors" element={<PermissionGuard permission="suppliers.read"><VendorListPage /></PermissionGuard>} />
                <Route path="vendors/configuration" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_integration_health"><VendorConfigurationPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/compliance-queue" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_compliance_automation"><ComplianceQueuePage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/governance" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_governance_analytics"><VendorGovernancePage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/scorecards" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_scorecards"><ScorecardDefinitionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/integration-exceptions" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_outcome_facts"><VendorIntegrationExceptionsPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/change-requests" element={<PermissionGuard permission="vendors.portal.manage"><FeatureGate flagKey="submodule:inventory:vendor_portal"><ProfileChangeRequestsPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/change-requests/:id" element={<PermissionGuard permission="vendors.portal.manage"><FeatureGate flagKey="submodule:inventory:vendor_portal"><ProfileChangeRequestDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/finance-approvals" element={<PermissionGuard permission="vendor_finance.approve"><FeatureGate flagKey="action:inventory:vendor_payee_change_control"><PayeeChangeApprovalsPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/finance-approvals/:id" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="action:inventory:vendor_payee_change_control"><PayeeChangeDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="finance-approvals" element={<PermissionGuard permission="vendor_finance.approve"><FeatureGate flagKey="action:inventory:vendor_payee_change_control"><PayeeChangeApprovalsPage /></FeatureGate></PermissionGuard>} />
                <Route path="finance-approvals/:id" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="action:inventory:vendor_payee_change_control"><PayeeChangeDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/corrective-actions" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_corrective_actions"><CorrectiveActionsListPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/corrective-actions/:id" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_corrective_actions"><CorrectiveActionDetailPage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/review-queue" element={<PermissionGuard permission="suppliers.read"><FeatureGate flagKey="submodule:inventory:vendor_lifecycle"><ReviewQueuePage /></FeatureGate></PermissionGuard>} />
                <Route path="vendors/:id" element={<PermissionGuard permission="suppliers.read"><VendorDetailPage /></PermissionGuard>} />
                <Route path="vendors/:id/360" element={<PermissionGuard permission="suppliers.read"><Vendor360Page /></PermissionGuard>} />
                <Route path="vendors/contracts" element={<PermissionGuard permission="suppliers.read"><ContractsPage /></PermissionGuard>} />

                {/* Legacy Redirects */}
                <Route path="products" element={<Navigate to="../items" replace />} />
                <Route path="products/:id" element={<ProductIdRedirect />} />
            </Routes>
        </Layout>
    );
};

export default App;
