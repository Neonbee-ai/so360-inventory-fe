import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useShellBridge, useVocabulary } from '@so360/shell-context';
import {
    Alert, Badge, Button, Card, Cluster, DataTable, DescriptionList, DetailPageTemplate, EmptyState, Modal, Stack, Text, TextField, useConfirm,
} from '@so360/design-system';
import { stockTransferService, type StockTransfer, type TransferLine } from '../../services/stockTransferService';
import { useInventoryFormatters } from '../../utils/formatters';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { isClientOwnedStockEnabled, ownerLabel, ownerOf } from '../../utils/clientOwnedStock';
import { TRANSFER_STATUS, newIdempotencyKey } from './transferStatus';
import {
    emptyDraft, inTransitBatches, isTracked, receiveDraft, selectionFor, validateLineTracking, type LineTrackingDraft,
} from './transferTracking';
import { ShipTrackingSection, TransferTrackingFields, receiveOptionsFor, useShipOptions } from './TransferTrackingFields';

const TransferDetailPage = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const { t } = useVocabulary();
    const [confirm, confirmDialog] = useConfirm();
    const [transfer, setTransfer] = useState<StockTransfer | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [receiveOpen, setReceiveOpen] = useState(false);
    const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});
    const [receiveTracking, setReceiveTracking] = useState<Record<string, LineTrackingDraft>>({});
    const [shipOpen, setShipOpen] = useState(false);
    const [shipTracking, setShipTracking] = useState<Record<string, LineTrackingDraft>>({});
    const ownerEnabled = isClientOwnedStockEnabled(useShellBridge());
    const ownerNames = useOwnerNames([transfer?.owner_customer_id], ownerEnabled);
    const shipPicker = useShipOptions(transfer?.lines, transfer?.from_warehouse_id, shipOpen);

    const trail = [{ label: t('transfers', 'Transfers'), to: '/inventory/transfers', onClick: () => navigate('/inventory/transfers') }];

    const load = useCallback(async () => {
        try {
            setTransfer(await stockTransferService.get(id));
            setError(null);
        } catch (e: any) {
            setError(e?.message || 'Transfer not found');
        } finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => { load(); }, [load]);

    const run = async (fn: () => Promise<StockTransfer>) => {
        setBusy(true);
        setError(null);
        try {
            setTransfer(await fn());
            setReceiveOpen(false);
            setShipOpen(false);
        } catch (e: any) {
            setError(e?.message || 'Action failed');
        } finally {
            setBusy(false);
        }
    };

    if (loading) return <DetailPageTemplate title="Loading transfer" trail={trail} loading />;
    if (!transfer) {
        return (
            <DetailPageTemplate title={t('transfer', 'Transfer')} trail={trail}>
                <EmptyState title={error || 'Transfer not found'} action={{ label: 'Back to transfers', onClick: () => navigate('/inventory/transfers') }} />
            </DetailPageTemplate>
        );
    }

    const lines = transfer.lines ?? [];
    const st = TRANSFER_STATUS[transfer.status];

    const ship = async () => {
        if (lines.some(isTracked)) {
            setShipTracking(Object.fromEntries(lines.filter(isTracked).map((l) => [l.id, emptyDraft()])));
            setError(null);
            setShipOpen(true);
            return;
        }
        if (await confirm({ title: 'Ship transfer', message: `Stock leaves ${transfer.from_warehouse_name ?? 'the source warehouse'} now and is held in transit until received.`, confirmLabel: 'Ship' })) {
            run(() => stockTransferService.ship(transfer.id, newIdempotencyKey()));
        }
    };
    const cancel = async () => {
        const inTransit = transfer.status === 'in_transit';
        if (await confirm({
            title: 'Cancel transfer',
            message: inTransit ? 'Stock still in transit returns to the source warehouse.' : 'This draft will be cancelled.',
            confirmLabel: 'Cancel transfer',
            intent: 'danger',
        })) {
            run(() => stockTransferService.cancel(transfer.id, newIdempotencyKey()));
        }
    };
    const submitShip = () => {
        const tracked = lines.filter(isTracked);
        for (const l of tracked) {
            const message = validateLineTracking(l, l.quantity, shipTracking[l.id] ?? emptyDraft(), shipPicker.options.batches[l.id] ?? []);
            if (message) { setError(message); return; }
        }
        run(() => stockTransferService.ship(
            transfer.id,
            newIdempotencyKey(),
            tracked.map((l) => ({ line_id: l.id, ...selectionFor(l, shipTracking[l.id] ?? emptyDraft()) })),
        ));
    };
    const openReceive = () => {
        setReceiveQty(Object.fromEntries(lines.map((l) => [l.id, String(l.quantity_in_transit)])));
        setReceiveTracking(Object.fromEntries(lines.filter(isTracked).map((l) => [l.id, receiveDraft(l)])));
        setError(null);
        setReceiveOpen(true);
    };
    const submitReceive = () => {
        const payload = lines
            .map((l) => ({ line_id: l.id, quantity: parseFloat(receiveQty[l.id] ?? '0') || 0 }))
            .filter((l) => l.quantity > 0);
        const over = lines.find((l) => (parseFloat(receiveQty[l.id] ?? '0') || 0) > l.quantity_in_transit);
        if (payload.length === 0) { setError('Enter a quantity to receive'); return; }
        if (over) { setError('Cannot receive more than is in transit'); return; }
        for (const p of payload) {
            const l = lines.find((x) => x.id === p.line_id);
            if (!l || !isTracked(l)) continue;
            const message = validateLineTracking(l, p.quantity, receiveTracking[l.id] ?? emptyDraft(), inTransitBatches(l));
            if (message) { setError(message); return; }
        }
        const withTracking = payload.map((p) => {
            const l = lines.find((x) => x.id === p.line_id);
            return l && isTracked(l) ? { ...p, ...selectionFor(l, receiveTracking[l.id] ?? emptyDraft()) } : p;
        });
        run(() => stockTransferService.receive(transfer.id, withTracking, newIdempotencyKey()));
    };

    const primaryAction =
        transfer.status === 'draft' ? <Button onClick={ship} loading={busy}>Ship</Button>
        : transfer.status === 'in_transit' ? <Button onClick={openReceive} loading={busy}>Receive</Button>
        : undefined;
    const overflowActions = transfer.status === 'draft' || transfer.status === 'in_transit'
        ? [{ label: 'Cancel transfer', danger: true, onSelect: cancel }]
        : [];

    return (
        <DetailPageTemplate
            title={transfer.transfer_number}
            trail={trail}
            status={<Badge tone={st.tone}>{st.label}</Badge>}
            primaryAction={primaryAction}
            overflowActions={overflowActions}
            sidePanel={
                <Card title="Transfer details">
                    <DescriptionList
                        columns={1}
                        items={[
                            { label: 'From', value: transfer.from_warehouse_name || '-' },
                            { label: 'To', value: transfer.to_warehouse_name || '-' },
                            ...(ownerEnabled ? [{ label: 'Stock owner', value: ownerLabel(ownerOf(transfer), ownerNames) }] : []),
                            { label: 'Reference', value: transfer.reference || '-' },
                            { label: 'Expected', value: transfer.expected_at ? formatters.formatDate(transfer.expected_at) : '-' },
                            { label: 'Shipped', value: transfer.shipped_at ? formatters.formatDateTime(transfer.shipped_at) : '-' },
                            { label: 'Received', value: transfer.received_at ? formatters.formatDateTime(transfer.received_at) : '-' },
                            ...(transfer.notes ? [{ label: 'Notes', value: transfer.notes }] : []),
                        ]}
                    />
                </Card>
            }
        >
            {error && !receiveOpen && !shipOpen && <Alert variant="error">{error}</Alert>}
            <Card title="Lines">
                <DataTable
                    columns={[
                        { key: 'item', header: 'Item', alwaysVisible: true, render: (l: TransferLine) => (
                            <Stack gap="none">
                                <Text weight="medium">{l.item?.name ?? l.item_id}</Text>
                                {l.item?.sku && <Text tone="muted" mono size="caption">{l.item.sku}</Text>}
                            </Stack>
                        ) },
                        { key: 'quantity', header: 'Quantity', align: 'right', render: (l: TransferLine) => l.quantity },
                        { key: 'shipped', header: 'Shipped', align: 'right', render: (l: TransferLine) => l.quantity_shipped },
                        { key: 'in_transit', header: 'In transit', align: 'right', render: (l: TransferLine) => l.quantity_in_transit },
                        { key: 'received', header: 'Received', align: 'right', render: (l: TransferLine) => l.quantity_received },
                        { key: 'returned', header: 'Returned', align: 'right', render: (l: TransferLine) => l.quantity_returned },
                        { key: 'tracking', header: 'Serial / batch', render: (l: TransferLine) => (
                            (l.tracking ?? []).length === 0 ? '-' : (l.tracking ?? []).map((r) => (
                                r.serial_number ?? `${r.batch_number ?? r.batch_id} x ${r.quantity}`
                            )).join(', ')
                        ) },
                    ]}
                    rows={lines}
                    rowKey={(l: TransferLine) => l.id}
                />
            </Card>
            <Modal
                open={receiveOpen}
                onClose={() => setReceiveOpen(false)}
                title="Receive stock"
                footer={
                    <Cluster justify="end">
                        <Button variant="secondary" onClick={() => setReceiveOpen(false)}>Cancel</Button>
                        <Button onClick={submitReceive} loading={busy}>Receive</Button>
                    </Cluster>
                }
            >
                <DataTable
                    columns={[
                        { key: 'item', header: 'Item', alwaysVisible: true, render: (l: TransferLine) => l.item?.name ?? l.item_id },
                        { key: 'in_transit', header: 'In transit', align: 'right', render: (l: TransferLine) => l.quantity_in_transit },
                        { key: 'receive', header: 'Receive now', align: 'right', render: (l: TransferLine) => (
                            <TextField
                                name={`receive-${l.id}`}
                                type="number"
                                min="0"
                                max={l.quantity_in_transit}
                                step="0.001"
                                aria-label={`Quantity to receive for ${l.item?.name ?? 'item'}`}
                                value={receiveQty[l.id] ?? ''}
                                onChange={(e) => setReceiveQty((prev) => ({ ...prev, [l.id]: e.target.value }))}
                            />
                        ) },
                    ]}
                    rows={lines.filter((l) => l.quantity_in_transit > 0)}
                    rowKey={(l: TransferLine) => l.id}
                />
                {lines.filter((l) => isTracked(l) && l.quantity_in_transit > 0 && (parseFloat(receiveQty[l.id] ?? '0') || 0) > 0).map((l) => (
                    <TransferTrackingFields
                        key={l.id}
                        line={l}
                        draft={receiveTracking[l.id] ?? emptyDraft()}
                        {...receiveOptionsFor(l)}
                        onChange={(next) => setReceiveTracking((prev) => ({ ...prev, [l.id]: next }))}
                    />
                ))}
                {receiveOpen && error && <Alert variant="error">{error}</Alert>}
            </Modal>
            <Modal
                open={shipOpen}
                onClose={() => setShipOpen(false)}
                title="Ship transfer"
                description={`Choose the serial numbers and batches leaving ${transfer.from_warehouse_name ?? 'the source warehouse'}.`}
                footer={
                    <Cluster justify="end">
                        <Button variant="secondary" onClick={() => setShipOpen(false)}>Cancel</Button>
                        <Button onClick={submitShip} loading={busy} disabled={shipPicker.loading || !!shipPicker.error}>Ship</Button>
                    </Cluster>
                }
            >
                <ShipTrackingSection
                    lines={shipPicker.trackedLines}
                    options={shipPicker.options}
                    loading={shipPicker.loading}
                    error={shipPicker.error}
                    drafts={shipTracking}
                    onChange={(lineId, next) => setShipTracking((prev) => ({ ...prev, [lineId]: next }))}
                />
                {shipOpen && error && <Alert variant="error">{error}</Alert>}
            </Modal>
            {confirmDialog}
        </DetailPageTemplate>
    );
};

export default TransferDetailPage;
