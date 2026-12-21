import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Alert, Badge, Button, DataTable, EmptyState, ListPageTemplate, Pagination, Tabs } from '@so360/design-system';
import { errorMessage } from '../../services/clientAsnService';
import { handlingUnitService, type HandlingUnit, type HuListResult, type HuStatus } from '../../services/handlingUnitService';
import { useInventoryFormatters } from '../../utils/formatters';
import { HU_STATUS, HU_TABS, HU_TYPE_LABEL } from './handlingUnitStatus';

const PAGE_SIZE = 25;

const HandlingUnitListPage = () => {
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const [status, setStatus] = useState<HuStatus>('open');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<HuListResult | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const rows = result?.data ?? [];
    const total = result?.total ?? 0;

    useEffect(() => {
        let alive = true;
        setLoading(true);
        handlingUnitService
            .list({ status, search: search.trim() || undefined, page, limit: PAGE_SIZE })
            .then((res) => { if (alive) { setResult(res); setError(null); } })
            .catch((e: unknown) => { if (alive) setError(errorMessage(e, 'Failed to load handling units')); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [status, search, page, reloadKey]);

    const open = (r: HandlingUnit) => navigate(`/inventory/handling-units/${r.id}`);
    const create = () => navigate('/inventory/handling-units/new');

    return (
        <ListPageTemplate
            trail={[]}
            title="Handling units"
            description="Pallets, cartons and totes with scannable labels. Contents move with the unit."
            count={total}
            primaryAction={<Button onClick={create}><Plus size={16} aria-hidden="true" /> New handling unit</Button>}
            views={(
                <Tabs
                    name="hu-status"
                    variant="pill"
                    items={HU_TABS}
                    value={status}
                    onChange={(id) => { setStatus(id as HuStatus); setPage(1); }}
                />
            )}
            searchPlaceholder="Scan or type a pallet code..."
            onSearch={(q) => { setSearch(q); setPage(1); }}
            loading={loading}
            loadingColumns={6}
            isEmpty={!loading && !error && rows.length === 0}
            empty={<EmptyState title={search ? 'No handling unit matches this code.' : 'No handling units in this stage.'} action={{ label: 'New handling unit', onClick: create }} />}
            notice={error ? <Alert variant="error">{error} <Button variant="ghost" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button></Alert> : undefined}
            pagination={total > PAGE_SIZE ? (
                <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
            ) : undefined}
        >
            <DataTable
                data-testid="handling-unit-table"
                columns={[
                    { key: 'code', header: 'Code', alwaysVisible: true, render: (r: HandlingUnit) => r.code },
                    { key: 'type', header: 'Type', render: (r: HandlingUnit) => HU_TYPE_LABEL[r.hu_type] },
                    { key: 'lines', header: 'Content lines', align: 'right', render: (r: HandlingUnit) => r.content_lines ?? 0 },
                    { key: 'owner', header: 'Owner', hideBelow: 'expanded', render: (r: HandlingUnit) => (r.owner_customer_id ? 'Client' : 'Own stock') },
                    { key: 'created', header: 'Created', hideBelow: 'expanded', render: (r: HandlingUnit) => formatters.formatDate(r.created_at) },
                    { key: 'status', header: 'Status', render: (r: HandlingUnit) => <Badge tone={HU_STATUS[r.status].tone}>{HU_STATUS[r.status].label}</Badge> },
                ]}
                rows={rows}
                rowKey={(r: HandlingUnit) => r.id}
                onRowClick={open}
            />
        </ListPageTemplate>
    );
};

export default HandlingUnitListPage;
