import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Alert, Badge, Button, DataTable, EmptyState, ListPageTemplate, Pagination, Tabs } from '@so360/design-system';
import { clientAsnService, errorMessage, type AsnListResult, type AsnStatus, type ClientAsn } from '../../services/clientAsnService';
import { useInventoryFormatters } from '../../utils/formatters';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { ASN_STATUS, ASN_TABS } from './clientAsnStatus';

const PAGE_SIZE = 25;

const ClientAsnListPage = () => {
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const [status, setStatus] = useState<AsnStatus>('submitted');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<AsnListResult | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const rows = result?.data ?? [];
    const ownerNames = useOwnerNames(rows.map((r) => r.owner_customer_id), true);

    useEffect(() => {
        let alive = true;
        setLoading(true);
        clientAsnService
            .list({ status, search: search.trim() || undefined, page, limit: PAGE_SIZE })
            .then((res) => { if (alive) { setResult(res); setError(null); } })
            .catch((e: unknown) => { if (alive) setError(errorMessage(e, 'Failed to load ASNs')); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [status, search, page, reloadKey]);

    const total = result?.total ?? 0;
    const newAsn = <Button onClick={() => navigate('/client-inbound/new')}><Plus size={16} aria-hidden="true" /> New ASN</Button>;

    return (
        <ListPageTemplate
            trail={[]}
            title="Client inbound"
            description="Advance shipping notices from your clients, receipt against them and putaway to bins."
            count={total}
            primaryAction={newAsn}
            kpis={result ? [
                { id: 'expected-today', label: 'Expected today', value: result.summary.expected_today },
                { id: 'receiving', label: 'Receiving', value: result.summary.receiving },
                { id: 'variances', label: 'With variances', value: result.summary.with_variance },
            ] : undefined}
            views={(
                <Tabs
                    name="asn-status"
                    variant="pill"
                    items={ASN_TABS}
                    value={status}
                    onChange={(id) => { setStatus(id as AsnStatus); setPage(1); }}
                />
            )}
            searchPlaceholder="Search ASN number or client reference..."
            onSearch={(q) => { setSearch(q); setPage(1); }}
            loading={loading}
            loadingColumns={7}
            isEmpty={!loading && !error && rows.length === 0}
            empty={<EmptyState title={search ? 'No ASNs match this search.' : 'No ASNs in this stage.'} action={{ label: 'New ASN', onClick: () => navigate('/client-inbound/new') }} />}
            banner={error ? <Alert variant="error">{error} <Button variant="ghost" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button></Alert> : undefined}
            pagination={total > PAGE_SIZE ? (
                <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
            ) : undefined}
        >
            <DataTable
                data-testid="client-asn-table"
                columns={[
                    { key: 'asn_number', header: 'ASN', alwaysVisible: true, render: (r: ClientAsn) => <span className="text-nb-body font-medium text-fg">{r.asn_number}</span> },
                    { key: 'client', header: 'Client', render: (r: ClientAsn) => ownerNames[r.owner_customer_id] ?? 'Client' },
                    { key: 'reference', header: 'Client reference', render: (r: ClientAsn) => r.client_reference || '-' },
                    { key: 'carrier', header: 'Carrier', hideBelow: 'expanded', render: (r: ClientAsn) => r.carrier_name || '-' },
                    { key: 'expected_at', header: 'Expected', render: (r: ClientAsn) => (r.expected_at ? formatters.formatDate(r.expected_at) : '-') },
                    { key: 'type', header: 'Flow', hideBelow: 'expanded', render: (r: ClientAsn) => (r.is_cross_dock ? 'Cross-dock' : 'Putaway') },
                    { key: 'status', header: 'Status', render: (r: ClientAsn) => <Badge tone={ASN_STATUS[r.status].tone}>{ASN_STATUS[r.status].label}</Badge> },
                ]}
                rows={rows}
                rowKey={(r: ClientAsn) => r.id}
                onRowClick={(r: ClientAsn) => navigate(`/client-inbound/${r.id}`)}
            />
        </ListPageTemplate>
    );
};

export default ClientAsnListPage;
