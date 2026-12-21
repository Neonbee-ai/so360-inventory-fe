import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useShellBridge } from '@so360/shell-context';
import { Badge, Button, DataTable, EmptyState, Grid, KpiCard, ListPageTemplate, Tabs } from '@so360/design-system';
import { stockCountService } from '../../services/stockCountService';
import { useAuth } from '../../hooks/useAuth';
import { errorMessage } from '../../utils/apiError';
import { useInventoryFormatters } from '../../utils/formatters';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { isClientOwnedStockEnabled, ownerLabel, ownerOf } from '../../utils/clientOwnedStock';
import { STOCK_COUNT_STATUS, monthKey, type StockCount, type StockCountStatus } from '../../utils/stockCounts';
import { StockCountCreateDrawer } from './StockCountCreateDrawer';
import { useWarehouses } from './useWarehouseNames';

type Tab = 'all' | StockCountStatus;
const TABS: Array<{ id: Tab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'draft', label: 'Draft' },
    { id: 'posted', label: 'Posted' },
];

const StockCountListPage = () => {
    const navigate = useNavigate();
    const shell = useShellBridge();
    const { can } = useAuth();
    const formatters = useInventoryFormatters();
    const { warehouses, names: warehouseNames } = useWarehouses();
    const ownerEnabled = isClientOwnedStockEnabled(shell);
    const [counts, setCounts] = useState<StockCount[]>([]);
    const [tab, setTab] = useState<Tab>('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const ownerNames = useOwnerNames(counts.map((c) => c.owner_customer_id), ownerEnabled);

    const load = useCallback(() => {
        setLoading(true);
        return stockCountService.list()
            .then((rows) => { setCounts(rows); setError(null); })
            .catch((e: unknown) => setError(errorMessage(e, 'Failed to load stock counts')))
            .finally(() => setLoading(false));
    }, []);
    useEffect(() => { load(); }, [load]);

    const rows = tab === 'all' ? counts : counts.filter((c) => c.status === tab);
    const thisMonth = monthKey(new Date().toISOString());
    const draftCount = counts.filter((c) => c.status === 'draft').length;
    const postedThisMonth = counts.filter((c) => c.status === 'posted' && monthKey(c.posted_at ?? c.count_date) === thisMonth).length;

    return (
        <>
            <ListPageTemplate
                trail={[]}
                title="Stock counts"
                description="Count what is on the shelf, review variances and post the adjustments."
                count={rows.length}
                primaryAction={can('stockcounts.create') ? <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" /> New count</Button> : undefined}
                kpis={(
                    <Grid columns={3} gap="md">
                        <KpiCard label="Draft counts" value={draftCount} />
                        <KpiCard label="Posted this month" value={postedThisMonth} />
                        <KpiCard label="Total counts" value={counts.length} />
                    </Grid>
                )}
                kpisCollapsible
                views={<Tabs name="stock-count-status" variant="pill" items={TABS} value={tab} onChange={(id) => setTab(id as Tab)} />}
                loading={loading}
                isEmpty={!loading && (!!error || rows.length === 0)}
                empty={error
                    ? <EmptyState title={error} action={{ label: 'Retry', onClick: () => { load(); } }} />
                    : <EmptyState title="No stock counts yet." description="Start a count to compare the shelf with the books." />}
            >
                <DataTable
                    data-testid="stock-count-table"
                    columns={[
                        { key: 'count_date', header: 'Count date', alwaysVisible: true, render: (c: StockCount) => formatters.formatDate(c.count_date) },
                        { key: 'warehouse', header: 'Warehouse', render: (c: StockCount) => warehouseNames[c.warehouse_id] ?? '-' },
                        ...(ownerEnabled ? [{ key: 'owner', header: 'Owner', render: (c: StockCount) => ownerLabel(ownerOf(c), ownerNames) }] : []),
                        { key: 'notes', header: 'Notes', render: (c: StockCount) => c.notes || '-' },
                        { key: 'posted_at', header: 'Posted', render: (c: StockCount) => (c.posted_at ? formatters.formatDateTime(c.posted_at) : '-') },
                        { key: 'status', header: 'Status', render: (c: StockCount) => <Badge tone={STOCK_COUNT_STATUS[c.status].tone}>{STOCK_COUNT_STATUS[c.status].label}</Badge> },
                    ]}
                    rows={rows}
                    rowKey={(c: StockCount) => c.id}
                    onRowClick={(c: StockCount) => navigate(`/inventory/stock-counts/${c.id}`)}
                />
            </ListPageTemplate>
            <StockCountCreateDrawer
                open={creating}
                onClose={() => setCreating(false)}
                onCreated={(c) => { setCreating(false); navigate(`/inventory/stock-counts/${c.id}`); }}
                warehouses={warehouses}
                ownerEnabled={ownerEnabled}
            />
        </>
    );
};

export default StockCountListPage;
