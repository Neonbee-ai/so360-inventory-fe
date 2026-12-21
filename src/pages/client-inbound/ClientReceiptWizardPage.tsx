import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useShellBridge } from '@so360/shell-context';
import {
    Alert, Badge, Button, Cluster, DataTable, DetailPageTemplate, EmptyState, Stack, Textarea, TextField, WizardPageTemplate, type DataTableColumn,
} from '@so360/design-system';
import ItemSearchSelector from '../../components/ItemSearchSelector';
import { clientAsnService, errorMessage, type AsnLine, type ClientAsn, type ReceiptLinePayload } from '../../services/clientAsnService';
import { handlingUnitService, HANDLING_UNITS_FLAG } from '../../services/handlingUnitService';
import { useScanField } from '../../hooks/useScanField';
import { newIdempotencyKey } from '../transfers/transferStatus';
import { toNumber } from './clientAsnStatus';

interface Entry {
    key: string;
    asnLine: AsnLine | null;
    item_id: string;
    name: string;
    good: string;
    damaged: string;
    batch: string;
    serials: string;
}

const qty = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const serialList = (v: string): string[] => v.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

const ClientReceiptWizardPage = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const idempotencyKey = useRef(newIdempotencyKey());
    const [asn, setAsn] = useState<ClientAsn | null>(null);
    const [entries, setEntries] = useState<Entry[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const trail = [
        { label: 'Client inbound', to: '/inventory/client-inbound', onClick: () => navigate('/inventory/client-inbound') },
        { label: asn?.asn_number ?? 'ASN', to: `/inventory/client-inbound/${id}`, onClick: () => navigate(`/inventory/client-inbound/${id}`) },
    ];

    useEffect(() => {
        let alive = true;
        clientAsnService.get(id)
            .then((row) => {
                if (!alive) return;
                setAsn(row);
                setEntries((row.lines ?? []).map((l) => ({
                    key: l.id,
                    asnLine: l,
                    item_id: l.item_id,
                    name: l.item?.name ?? l.item_id,
                    good: String(Math.max(0, toNumber(l.expected_qty) - toNumber(l.received_qty) - toNumber(l.damaged_qty))),
                    damaged: '0',
                    batch: l.batch_number ?? '',
                    serials: '',
                })));
            })
            .catch((e: unknown) => { if (alive) setLoadError(errorMessage(e, 'ASN not found')); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [id]);

    const update = (key: string, patch: Partial<Entry>) =>
        setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, ...patch } : e)));
    const active = useMemo(() => entries.filter((e) => e.item_id && (qty(e.good) > 0 || qty(e.damaged) > 0)), [entries]);

    const scanEnabled = useShellBridge()?.isFeatureEnabled?.(HANDLING_UNITS_FLAG) === true;
    const scanned = useRef(new Set<string>());
    const warehouseId = asn?.warehouse_id;
    const onScan = useCallback(async (code: string) => {
        setError(null);
        try {
            const res = await handlingUnitService.scan(code, warehouseId);
            if (res.kind !== 'item') { setError('Scan an item barcode or SKU here.'); return; }
            setEntries((prev) => {
                const hit = prev.find((e) => e.item_id === res.id);
                if (!hit) {
                    scanned.current.add(`new-${res.id}`);
                    return [...prev, { key: `x-${prev.length}-${Date.now()}`, asnLine: null, item_id: res.id, name: res.label, good: '1', damaged: '0', batch: '', serials: '' }];
                }
                const first = !scanned.current.has(hit.key);
                scanned.current.add(hit.key);
                return prev.map((e) => (e.key === hit.key ? { ...e, good: first ? '1' : String(qty(e.good) + 1) } : e));
            });
        } catch (e: unknown) {
            setError(errorMessage(e, 'Scan failed'));
        }
    }, [warehouseId]);
    const scanField = useScanField(onScan);

    if (loading) return <DetailPageTemplate title="Loading ASN" trail={trail} loading />;
    if (!asn || loadError) {
        return (
            <DetailPageTemplate title="Receive" trail={trail}>
                <EmptyState title={loadError || 'ASN not found'} action={{ label: 'Back to client inbound', onClick: () => navigate('/inventory/client-inbound') }} />
            </DetailPageTemplate>
        );
    }
    if (asn.status !== 'submitted' && asn.status !== 'receiving') {
        return (
            <DetailPageTemplate title={`Receive ${asn.asn_number}`} trail={trail}>
                <EmptyState title={`This ASN is ${asn.status}; only submitted or receiving ASNs can be received.`} action={{ label: 'Back to ASN', onClick: () => navigate(`/inventory/client-inbound/${asn.id}`) }} />
            </DetailPageTemplate>
        );
    }

    const addUnexpected = () =>
        setEntries((prev) => [...prev, { key: `x-${prev.length}-${Date.now()}`, asnLine: null, item_id: '', name: '', good: '1', damaged: '0', batch: '', serials: '' }]);

    const quantityColumns: DataTableColumn<Entry>[] = [
        {
            key: 'item', header: 'Item', alwaysVisible: true,
            render: (e) => (e.item_id
                ? `${e.name}${e.asnLine ? '' : ' (unexpected)'}`
                : <ItemSearchSelector value={e.item_id} selectedName={e.name} onSelect={(it) => update(e.key, { item_id: it.id, name: it.name })} />),
        },
        { key: 'expected', header: 'Expected', align: 'right', render: (e) => (e.asnLine ? toNumber(e.asnLine.expected_qty) : '-') },
        { key: 'so_far', header: 'Received so far', align: 'right', render: (e) => (e.asnLine ? toNumber(e.asnLine.received_qty) : '-') },
        {
            key: 'good', header: 'Good now', align: 'right',
            render: (e) => <TextField name={`good-${e.key}`} type="number" min="0" step="0.001" aria-label={`Good quantity for ${e.name || 'item'}`} value={e.good} onChange={(ev) => update(e.key, { good: ev.target.value })} />,
        },
        {
            key: 'damaged', header: 'Damaged now', align: 'right',
            render: (e) => <TextField name={`damaged-${e.key}`} type="number" min="0" step="0.001" aria-label={`Damaged quantity for ${e.name || 'item'}`} value={e.damaged} onChange={(ev) => update(e.key, { damaged: ev.target.value })} />,
        },
    ];

    const trackingColumns: DataTableColumn<Entry>[] = [
        { key: 'item', header: 'Item', alwaysVisible: true, render: (e) => e.name },
        { key: 'good', header: 'Good', align: 'right', render: (e) => qty(e.good) },
        {
            key: 'batch', header: 'Batch',
            render: (e) => <TextField name={`batch-${e.key}`} aria-label={`Batch for ${e.name}`} value={e.batch} onChange={(ev) => update(e.key, { batch: ev.target.value })} />,
        },
        {
            key: 'serials', header: 'Serial numbers',
            render: (e) => <Textarea name={`serials-${e.key}`} aria-label={`Serial numbers for ${e.name}`} rows={2} value={e.serials} onChange={(ev) => update(e.key, { serials: ev.target.value })} />,
        },
    ];

    const reviewRows = active.map((e) => {
        const expected = e.asnLine ? toNumber(e.asnLine.expected_qty) : 0;
        const after = (e.asnLine ? toNumber(e.asnLine.received_qty) : 0) + qty(e.good);
        const kind = !e.asnLine ? 'Unexpected' : after > expected ? 'Over' : qty(e.damaged) > 0 ? 'Damaged' : after < expected ? 'Short so far' : 'Matches';
        return { e, expected, after, kind };
    });

    const finish = async () => {
        const lines: ReceiptLinePayload[] = active.map((e) => ({
            ...(e.asnLine ? { asn_line_id: e.asnLine.id } : {}),
            item_id: e.item_id,
            qty_good: qty(e.good),
            qty_damaged: qty(e.damaged),
            ...(e.batch.trim() ? { batch_number: e.batch.trim() } : {}),
            ...(serialList(e.serials).length ? { serial_numbers: serialList(e.serials) } : {}),
        }));
        setSaving(true);
        setError(null);
        try {
            await clientAsnService.receive(asn.id, idempotencyKey.current, lines);
            navigate(`/inventory/client-inbound/${asn.id}`);
        } catch (err: unknown) {
            setError(errorMessage(err, 'Receipt failed'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <WizardPageTemplate
            title={`Receive ${asn.asn_number}`}
            description="Enter what arrived, add batch or serial details, then confirm. Damaged units are recorded but not added to stock."
            trail={trail}
            onCancel={() => navigate(`/inventory/client-inbound/${asn.id}`)}
            onFinish={finish}
            finishLabel="Confirm receipt"
            finishing={saving}
            steps={[
                {
                    id: 'quantities',
                    label: 'Quantities',
                    content: (
                        <Stack gap="region">
                            {scanEnabled && (
                                <TextField name="scan-item" label="Scan items as they arrive" placeholder="Scan and press Enter"
                                    value={scanField.value} onChange={scanField.onChange} onKeyDown={scanField.onKeyDown} />
                            )}
                            <DataTable columns={quantityColumns} rows={entries} rowKey={(e: Entry) => e.key} />
                            <Cluster><Button type="button" variant="ghost" size="sm" onClick={addUnexpected}>+ Add unexpected item</Button></Cluster>
                        </Stack>
                    ),
                    validate: () => {
                        if (entries.some((e) => !e.item_id && (qty(e.good) > 0 || qty(e.damaged) > 0))) return 'Choose an item for every unexpected line';
                        return active.length > 0 || 'Enter a good or damaged quantity for at least one line';
                    },
                },
                {
                    id: 'tracking',
                    label: 'Batch and serials',
                    description: 'Only needed for batch or serial tracked items. One serial per good unit.',
                    content: (
                        <DataTable
                            columns={trackingColumns}
                            rows={active.filter((e) => qty(e.good) > 0)}
                            rowKey={(e: Entry) => e.key}
                            emptyState={<EmptyState title="Nothing to book to stock, only damaged units" />}
                        />
                    ),
                },
                {
                    id: 'review',
                    label: 'Review',
                    description: 'Check the variance against the ASN before booking the stock.',
                    content: (
                        <Stack gap="region">
                            <DataTable
                                columns={[
                                    { key: 'item', header: 'Item', alwaysVisible: true, render: (r: typeof reviewRows[number]) => r.e.name },
                                    { key: 'expected', header: 'Expected', align: 'right', render: (r: typeof reviewRows[number]) => (r.e.asnLine ? r.expected : '-') },
                                    { key: 'after', header: 'Received after', align: 'right', render: (r: typeof reviewRows[number]) => r.after },
                                    { key: 'damaged', header: 'Damaged', align: 'right', render: (r: typeof reviewRows[number]) => qty(r.e.damaged) },
                                    { key: 'variance', header: 'Result', render: (r: typeof reviewRows[number]) => (
                                        <Badge tone={r.kind === 'Matches' ? 'success' : r.kind === 'Short so far' ? 'info' : 'warning'}>{r.kind}</Badge>
                                    ) },
                                ]}
                                rows={reviewRows}
                                rowKey={(r: typeof reviewRows[number]) => r.e.key}
                            />
                            {error && <Alert variant="error">{error}</Alert>}
                        </Stack>
                    ),
                },
            ]}
        />
    );
};

export default ClientReceiptWizardPage;
