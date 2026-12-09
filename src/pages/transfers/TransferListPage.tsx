import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useVocabulary } from '@so360/shell-context';
import { Badge, Button, DataTable, EmptyState, ListPageTemplate, Tabs } from '@so360/design-system';
import { stockTransferService, type StockTransfer, type TransferStatus } from '../../services/stockTransferService';
import { useInventoryFormatters } from '../../utils/formatters';
import { TRANSFER_STATUS } from './transferStatus';

const TABS: Array<{ id: TransferStatus; label: string }> = [
    { id: 'draft', label: 'Draft' },
    { id: 'in_transit', label: 'In transit' },
    { id: 'received', label: 'Received' },
];

const TransferListPage = () => {
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const { t } = useVocabulary();
    const [status, setStatus] = useState<TransferStatus>('in_transit');
    const [rows, setRows] = useState<StockTransfer[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        setLoading(true);
        stockTransferService
            .list(status)
            .then((res) => { if (alive) { setRows(res.data); setError(null); } })
            .catch((e) => { if (alive) setError(e?.message || 'Failed to load transfers'); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [status]);

    return (
        <ListPageTemplate
            trail={[]}
            title={t('transfers', 'Transfers')}
            description="Move stock between warehouses with an in-transit stage."
            count={rows.length}
            primaryAction={<Button onClick={() => navigate('/transfers/new')}><Plus size={16} aria-hidden="true" /> {`New ${t('transfer', 'transfer').toLowerCase()}`}</Button>}
            views={(
                <Tabs
                    name="transfer-status"
                    variant="pill"
                    items={TABS}
                    value={status}
                    onChange={(id) => setStatus(id as TransferStatus)}
                />
            )}
            searchPlaceholder="Search transfers..."
            loading={loading}
            loadingColumns={6}
            isEmpty={!loading && rows.length === 0}
            empty={<EmptyState title={error ?? 'No transfers in this stage.'} />}
        >
            <DataTable
                data-testid="transfer-table"
                columns={[
                    { key: 'transfer_number', header: 'Transfer', render: (r: StockTransfer) => <span className="text-nb-body font-medium text-fg">{r.transfer_number}</span> },
                    { key: 'from', header: 'From', render: (r: StockTransfer) => r.from_warehouse_name || '-' },
                    { key: 'to', header: 'To', render: (r: StockTransfer) => r.to_warehouse_name || '-' },
                    { key: 'lines', header: 'Lines', align: 'right', render: (r: StockTransfer) => r.line_count ?? 0 },
                    { key: 'qty', header: 'Quantity', align: 'right', render: (r: StockTransfer) => r.total_quantity ?? 0 },
                    { key: 'expected_at', header: 'Expected', render: (r: StockTransfer) => (r.expected_at ? formatters.formatDate(r.expected_at) : '-') },
                    { key: 'status', header: 'Status', render: (r: StockTransfer) => <Badge tone={TRANSFER_STATUS[r.status].tone}>{TRANSFER_STATUS[r.status].label}</Badge> },
                ]}
                rows={rows}
                rowKey={(r: StockTransfer) => r.id}
                onRowClick={(r: StockTransfer) => navigate(`/transfers/${r.id}`)}
            />
        </ListPageTemplate>
    );
};

export default TransferListPage;
