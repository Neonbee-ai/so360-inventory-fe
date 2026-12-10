import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useShellBridge } from '@so360/shell-context';
import {
    Alert, Badge, Button, Card, DataTable, DescriptionList, DetailPageTemplate, EmptyState, Select, Stack, toast, useConfirm,
} from '@so360/design-system';
import { stockCountService } from '../../services/stockCountService';
import { useAuth } from '../../hooks/useAuth';
import { useInventoryFormatters } from '../../utils/formatters';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { isClientOwnedStockEnabled, ownerLabel, ownerOf } from '../../utils/clientOwnedStock';
import {
    STOCK_COUNT_STATUS, parseCountedQty, shortfallsWithoutReason, uncountedLines,
    type LossReason, type StockCount, type StockCountLine,
} from '../../utils/stockCounts';
import { useWarehouses } from './useWarehouseNames';

const StockCountDetailPage = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const shell = useShellBridge();
    const { can } = useAuth();
    const formatters = useInventoryFormatters();
    const [confirm, confirmDialog] = useConfirm();
    const { names: warehouseNames } = useWarehouses();
    const ownerEnabled = isClientOwnedStockEnabled(shell);
    const [count, setCount] = useState<StockCount | null>(null);
    const [reasons, setReasons] = useState<LossReason[]>([]);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    // A second click while the first post is in flight must not send a second request.
    const postingRef = useRef(false);
    const ownerNames = useOwnerNames([count?.owner_customer_id], ownerEnabled);

    const trail = [{ label: 'Stock counts', to: '/stock-counts', onClick: () => navigate('/stock-counts') }];

    const load = useCallback(async () => {
        try {
            setCount(await stockCountService.get(id));
            setNotFound(false);
            setError(null);
        } catch (e: any) {
            if (e?.status === 404) setNotFound(true);
            setError(e?.message || 'Failed to load the stock count');
        } finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        stockCountService.lossReasons().then(setReasons).catch(() => setReasons([]));
    }, []);

    if (loading) return <DetailPageTemplate title="Loading stock count" trail={trail} loading />;
    if (!count) {
        return (
            <DetailPageTemplate title="Stock count" trail={trail}>
                <EmptyState
                    title={notFound ? 'Stock count not found' : (error ?? 'Failed to load the stock count')}
                    action={notFound
                        ? { label: 'Back to stock counts', onClick: () => navigate('/stock-counts') }
                        : { label: 'Retry', onClick: () => { setLoading(true); load(); } }}
                />
            </DetailPageTemplate>
        );
    }

    const lines = count.lines ?? [];
    const draft = count.status === 'draft';
    const canEdit = draft && can('stockcounts.update');
    const canPost = draft && can('stockcounts.approve');
    const st = STOCK_COUNT_STATUS[count.status];

    const saveLine = async (line: StockCountLine, patch: { actual_qty?: number; reason_code?: string | null }) => {
        const actual = patch.actual_qty ?? line.actual_qty;
        if (actual === null || actual === undefined) return;
        setError(null);
        try {
            setCount(await stockCountService.saveLines(count.id, [{
                item_id: line.item_id,
                variant_id: line.variant_id,
                actual_qty: actual,
                reason_code: patch.reason_code !== undefined ? patch.reason_code : line.reason_code,
            }]));
        } catch (e: any) {
            if (e?.status === 409) { toast.error('This count was already posted.'); await load(); return; }
            setError(e?.message || 'Could not save the counted quantity');
        }
    };

    const commitQty = async (line: StockCountLine, raw: string) => {
        const qty = parseCountedQty(raw);
        if (qty === null) { setError('Counted quantity must be a number, zero or more, with up to 4 decimals.'); return; }
        await saveLine(line, { actual_qty: qty });
    };

    const post = async () => {
        if (postingRef.current || !draft) return;
        const missing = shortfallsWithoutReason(lines);
        if (missing.length > 0) {
            setError(`Choose a loss reason for every shortfall before posting (${missing.length} missing).`);
            return;
        }
        const skipped = uncountedLines(lines).length;
        const ok = await confirm({
            title: 'Post stock count',
            message: `This books one stock adjustment per variance and cannot be undone.${skipped > 0 ? ` ${skipped} line${skipped === 1 ? '' : 's'} without a counted quantity will be skipped.` : ''}`,
            confirmLabel: 'Post count',
        });
        if (!ok || postingRef.current) return;
        postingRef.current = true;
        setBusy(true);
        setError(null);
        try {
            setCount(await stockCountService.post(count.id));
            toast.success('Stock count posted.');
        } catch (e: any) {
            if (e?.status === 409) {
                toast.error('This count was already posted.');
                await load();
            } else {
                setError(e?.message || 'Failed to post the stock count');
            }
        } finally {
            postingRef.current = false;
            setBusy(false);
        }
    };

    const reasonOptions = [{ value: '', label: 'Select reason...' }, ...reasons.map((r) => ({ value: r.code, label: r.label }))];
    const reasonLabel = (code: string | null) => (code ? (reasons.find((r) => r.code === code)?.label ?? code) : '-');

    return (
        <DetailPageTemplate
            title={`Stock count ${formatters.formatDate(count.count_date)}`}
            trail={trail}
            status={<Badge tone={st.tone}>{st.label}</Badge>}
            primaryAction={canPost ? <Button onClick={post} loading={busy} disabled={busy || !draft}>Post count</Button> : undefined}
            sidePanel={
                <Card title="Count details">
                    <DescriptionList
                        columns={1}
                        items={[
                            { label: 'Warehouse', value: warehouseNames[count.warehouse_id] ?? '-' },
                            ...(ownerEnabled ? [{ label: 'Stock owner', value: ownerLabel(ownerOf(count), ownerNames) }] : []),
                            { label: 'Count date', value: formatters.formatDate(count.count_date) },
                            { label: 'Posted', value: count.posted_at ? formatters.formatDateTime(count.posted_at) : '-' },
                            { label: 'Net variance value', value: formatters.formatCurrency(count.total_variance_value ?? 0) },
                            ...(count.notes ? [{ label: 'Notes', value: count.notes }] : []),
                        ]}
                    />
                </Card>
            }
        >
            <Stack gap="region">
                {error && <Alert variant="error">{error}</Alert>}
                <Card title="Count sheet">
                    <DataTable
                        data-testid="count-sheet"
                        columns={[
                            { key: 'item', header: 'Item', alwaysVisible: true, render: (l: StockCountLine) => (
                                <Stack gap="none">
                                    <div className="text-nb-body font-medium text-fg">{l.item_name ?? l.item_id}</div>
                                    {l.sku && <div className="text-nb-caption text-fg-subtle">{l.sku}</div>}
                                </Stack>
                            ) },
                            { key: 'expected', header: 'Expected', align: 'right', render: (l: StockCountLine) => l.expected_qty },
                            {
                                key: 'actual', header: 'Counted', align: 'right',
                                render: (l: StockCountLine) => (l.actual_qty === null || l.actual_qty === undefined ? '-' : l.actual_qty),
                                ...(canEdit ? {
                                    editable: {
                                        label: 'Counted quantity',
                                        getValue: (l: StockCountLine) => (l.actual_qty === null || l.actual_qty === undefined ? '' : String(l.actual_qty)),
                                        onCommit: commitQty,
                                    },
                                } : {}),
                            },
                            { key: 'variance', header: 'Variance', align: 'right', render: (l: StockCountLine) => {
                                if (l.variance_qty === null || l.variance_qty === undefined) return '-';
                                const tone = l.variance_qty < 0 ? 'text-danger' : l.variance_qty > 0 ? 'text-success' : 'text-fg-muted';
                                return <span className={`tabular-nums ${tone}`}>{l.variance_qty > 0 ? `+${l.variance_qty}` : l.variance_qty}</span>;
                            } },
                            { key: 'value', header: 'Variance value', align: 'right', render: (l: StockCountLine) => (l.variance_value === null || l.variance_value === undefined ? '-' : formatters.formatCurrency(l.variance_value)) },
                            { key: 'reason', header: 'Loss reason', render: (l: StockCountLine) => {
                                const short = (l.variance_qty ?? 0) < 0;
                                if (!canEdit || !short) return short ? reasonLabel(l.reason_code) : '-';
                                return (
                                    <Select
                                        name={`reason-${l.id}`}
                                        aria-label={`Loss reason for ${l.item_name ?? 'item'}`}
                                        variant="inline"
                                        value={l.reason_code ?? ''}
                                        options={reasonOptions}
                                        onValueChange={(v) => saveLine(l, { reason_code: v || null })}
                                    />
                                );
                            } },
                        ]}
                        rows={lines}
                        rowKey={(l: StockCountLine) => l.id}
                        emptyState={<EmptyState title="No stock to count in this warehouse." />}
                    />
                </Card>
            </Stack>
            {confirmDialog}
        </DetailPageTemplate>
    );
};

export default StockCountDetailPage;
