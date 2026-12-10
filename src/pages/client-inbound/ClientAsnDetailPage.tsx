import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, DataTable, DescriptionList, DetailPageTemplate, EmptyState, Stack, useConfirm } from '@so360/design-system';
import { clientAsnService, type AsnLine, type AsnReceipt, type ClientAsn, type ReceiptLine, type VarianceLine } from '../../services/clientAsnService';
import { inventoryService } from '../../services/inventoryService';
import { useInventoryFormatters } from '../../utils/formatters';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { ASN_STATUS, VARIANCE_LABEL, toNumber } from './clientAsnStatus';

const ClientAsnDetailPage = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const [confirm, confirmDialog] = useConfirm();
    const [asn, setAsn] = useState<ClientAsn | null>(null);
    const [warehouseName, setWarehouseName] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const ownerNames = useOwnerNames([asn?.owner_customer_id], true);

    const trail = [{ label: 'Client inbound', to: '/client-inbound', onClick: () => navigate('/client-inbound') }];

    const load = useCallback(async () => {
        try {
            const row = await clientAsnService.get(id);
            setAsn(row);
            setError(null);
            inventoryService.getLocations().then((res: any) => {
                const list: Array<{ id: string; name: string }> = Array.isArray(res) ? res : (res?.data || res?.warehouses || []);
                setWarehouseName(list.find((w) => w.id === row.warehouse_id)?.name ?? null);
            }).catch(() => setWarehouseName(null));
        } catch (e: any) {
            setError(e?.message || 'ASN not found');
        } finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => { load(); }, [load]);

    const run = async (fn: () => Promise<ClientAsn>) => {
        setBusy(true);
        setError(null);
        try {
            setAsn(await fn());
        } catch (e: any) {
            setError(e?.message || 'Action failed');
        } finally {
            setBusy(false);
        }
    };

    if (loading) return <DetailPageTemplate title="Loading ASN" trail={trail} loading />;
    if (!asn) {
        return (
            <DetailPageTemplate title="ASN" trail={trail}>
                <EmptyState title={error || 'ASN not found'} action={{ label: 'Back to client inbound', onClick: () => navigate('/client-inbound') }} />
            </DetailPageTemplate>
        );
    }

    const st = ASN_STATUS[asn.status];
    const lines = asn.lines ?? [];
    const receipts = asn.receipts ?? [];
    const varianceByLine = new Map<string, VarianceLine>((asn.variance?.lines ?? []).map((v) => [v.asn_line_id, v]));
    const unexpected = asn.variance?.unexpected ?? [];

    const submit = () => run(() => clientAsnService.submit(asn.id));
    const cancel = async () => {
        if (await confirm({ title: 'Cancel ASN', message: 'The client notice is withdrawn. Nothing has been received against it.', confirmLabel: 'Cancel ASN', intent: 'danger' })) {
            run(() => clientAsnService.cancel(asn.id));
        }
    };
    const close = async () => {
        if (await confirm({ title: 'Close ASN', message: 'Lines not fully received are recorded as short and no more receipts are accepted.', confirmLabel: 'Close ASN' })) {
            run(() => clientAsnService.close(asn.id));
        }
    };
    const createOutbound = () => run(() => clientAsnService.retryCrossDock(asn.id));

    const needsOutbound = asn.is_cross_dock && !asn.cross_dock_order_id && (asn.status === 'received' || asn.status === 'closed');
    const primaryAction =
        asn.status === 'draft' ? <Button onClick={submit} loading={busy}>Submit</Button>
        : asn.status === 'submitted' || asn.status === 'receiving' ? <Button onClick={() => navigate(`/client-inbound/${asn.id}/receive`)}>Receive</Button>
        : needsOutbound ? <Button onClick={createOutbound} loading={busy}>Create outbound order</Button>
        : asn.status === 'received' && !asn.is_cross_dock ? <Button onClick={() => navigate(`/client-inbound/putaway?asn=${asn.id}`)}>Put away</Button>
        : undefined;
    const overflowActions = [
        ...(asn.status === 'draft' || asn.status === 'submitted' ? [{ label: 'Cancel ASN', danger: true, onSelect: cancel }] : []),
        ...(asn.status === 'receiving' || asn.status === 'received' ? [{ label: 'Close ASN', onSelect: close }] : []),
    ];

    return (
        <DetailPageTemplate
            title={asn.asn_number}
            trail={trail}
            status={<Badge tone={st.tone}>{st.label}</Badge>}
            primaryAction={primaryAction}
            overflowActions={overflowActions}
            sidePanel={
                <Stack gap="region">
                    <Card title="Client">
                        <DescriptionList
                            columns={1}
                            items={[
                                { label: 'Client', value: ownerNames[asn.owner_customer_id] ?? 'Client' },
                                { label: 'Client reference', value: asn.client_reference || '-' },
                                { label: 'Warehouse', value: warehouseName ?? '-' },
                                { label: 'Carrier', value: asn.carrier_name || '-' },
                            ]}
                        />
                    </Card>
                    <Card title="Dates">
                        <DescriptionList
                            columns={1}
                            items={[
                                { label: 'Expected', value: asn.expected_at ? formatters.formatDate(asn.expected_at) : '-' },
                                { label: 'Created', value: formatters.formatDateTime(asn.created_at) },
                                { label: 'Updated', value: formatters.formatDateTime(asn.updated_at) },
                            ]}
                        />
                    </Card>
                    <Card title="Flow">
                        <DescriptionList
                            columns={1}
                            items={[
                                { label: 'Type', value: asn.is_cross_dock ? 'Cross-dock' : 'Putaway to bin' },
                                ...(asn.is_cross_dock ? [
                                    { label: 'Ship to', value: asn.cross_dock_ship_to ? `${asn.cross_dock_ship_to.name}, ${asn.cross_dock_ship_to.city}` : '-' },
                                    { label: 'Outbound order', value: asn.cross_dock_order_id ?? 'Not created yet' },
                                ] : []),
                                ...(asn.notes ? [{ label: 'Notes', value: asn.notes }] : []),
                            ]}
                        />
                    </Card>
                </Stack>
            }
        >
            {error && <Alert variant="error">{error}</Alert>}
            <Card title="Lines">
                <DataTable
                    columns={[
                        { key: 'line', header: 'Item', alwaysVisible: true, render: (l: AsnLine) => (
                            <Stack gap="none">
                                <div className="text-nb-body font-medium text-fg">{l.item?.name ?? l.item_id}</div>
                                {l.item?.sku && <div className="text-nb-caption text-fg-subtle">{l.item.sku}</div>}
                            </Stack>
                        ) },
                        { key: 'batch', header: 'Batch', hideBelow: 'expanded', render: (l: AsnLine) => l.batch_number || '-' },
                        { key: 'expected', header: 'Expected', align: 'right', render: (l: AsnLine) => toNumber(l.expected_qty) },
                        { key: 'received', header: 'Received', align: 'right', render: (l: AsnLine) => toNumber(l.received_qty) },
                        { key: 'damaged', header: 'Damaged', align: 'right', render: (l: AsnLine) => toNumber(l.damaged_qty) },
                        { key: 'variance', header: 'Variance', align: 'right', render: (l: AsnLine) => {
                            const v = varianceByLine.get(l.id);
                            if (!v || !v.variance_kind) return '-';
                            const qty = v.variance_kind === 'short' ? -v.short_qty : v.variance_kind === 'over' ? v.variance_qty : v.damaged_qty;
                            return <Badge tone={v.variance_kind === 'over' ? 'warning' : 'danger'}>{`${VARIANCE_LABEL[v.variance_kind]} ${qty}`}</Badge>;
                        } },
                    ]}
                    rows={lines}
                    rowKey={(l: AsnLine) => l.id}
                    emptyState={<EmptyState title="No lines on this ASN" />}
                />
            </Card>
            {unexpected.length > 0 && (
                <Card title="Unexpected items received">
                    <DataTable
                        columns={[
                            { key: 'item', header: 'Item', alwaysVisible: true, render: (u: { item_id: string }) => {
                                const hit = receipts.flatMap((r) => r.lines).find((rl) => rl.item_id === u.item_id);
                                return hit?.item?.name ?? u.item_id;
                            } },
                            { key: 'received', header: 'Received', align: 'right', render: (u: { received_qty: number }) => u.received_qty },
                            { key: 'damaged', header: 'Damaged', align: 'right', render: (u: { damaged_qty: number }) => u.damaged_qty },
                        ]}
                        rows={unexpected}
                        rowKey={(u: { item_id: string }) => u.item_id}
                    />
                </Card>
            )}
            <Card title="Receipts">
                <DataTable
                    columns={[
                        { key: 'received_at', header: 'Received', alwaysVisible: true, render: (r: AsnReceipt) => formatters.formatDateTime(r.received_at) },
                        { key: 'lines', header: 'Lines', align: 'right', render: (r: AsnReceipt) => r.lines.length },
                        { key: 'good', header: 'Good', align: 'right', render: (r: AsnReceipt) => r.lines.reduce((s: number, l: ReceiptLine) => s + toNumber(l.qty_good), 0) },
                        { key: 'damaged', header: 'Damaged', align: 'right', render: (r: AsnReceipt) => r.lines.reduce((s: number, l: ReceiptLine) => s + toNumber(l.qty_damaged), 0) },
                    ]}
                    rows={receipts}
                    rowKey={(r: AsnReceipt) => r.id}
                    emptyState={<EmptyState title="Nothing received yet" />}
                />
            </Card>
            {confirmDialog}
        </DetailPageTemplate>
    );
};

export default ClientAsnDetailPage;
