import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useShellBridge } from '@so360/shell-context';
import { Alert, Button, Cluster, DataTable, EmptyState, Select, Stack, TextField, WizardPageTemplate, type DataTableColumn } from '@so360/design-system';
import ItemSearchSelector from '../../components/ItemSearchSelector';
import { OwnerSelect } from '../../components/owner/OwnerSelect';
import {
    clientAsnService, errorMessage, loadWarehouseBins, loadWarehouses, type BinOption, type PutawayMovePayload, type WarehouseRef,
} from '../../services/clientAsnService';
import { handlingUnitService, HANDLING_UNITS_FLAG } from '../../services/handlingUnitService';
import { useScanField } from '../../hooks/useScanField';
import { isClientOwnedStockEnabled, ownerBody } from '../../utils/clientOwnedStock';
import { newIdempotencyKey } from '../transfers/transferStatus';
import { toNumber } from './clientAsnStatus';

interface Row { key: string; item_id: string; name: string; quantity: string; bin_id: string }

const qty = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

const PutawayWizardPage = () => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const asnId = params.get('asn') ?? '';
    const ownerEnabled = isClientOwnedStockEnabled(useShellBridge());
    const idempotencyKey = useRef(newIdempotencyKey());
    const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
    const [warehouseId, setWarehouseId] = useState('');
    const [owner, setOwner] = useState('');
    const [asnNumber, setAsnNumber] = useState<string | null>(null);
    const [rows, setRows] = useState<Row[]>([]);
    const [bins, setBins] = useState<BinOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    const trail = [{ label: 'Client inbound', to: '/inventory/client-inbound', onClick: () => navigate('/inventory/client-inbound') }];

    useEffect(() => {
        let alive = true;
        const warehousesLoaded = loadWarehouses()
            .then((list) => { if (alive) setWarehouses(list); })
            .catch(() => { if (alive) setWarehouses([]); });
        const loadAsn = asnId
            ? clientAsnService.get(asnId).then((asn) => {
                if (!alive) return;
                setAsnNumber(asn.asn_number);
                setWarehouseId(asn.warehouse_id);
                setOwner(asn.owner_customer_id);
                setRows((asn.lines ?? [])
                    .filter((l) => toNumber(l.received_qty) > 0)
                    .map((l) => ({ key: l.id, item_id: l.item_id, name: l.item?.name ?? l.item_id, quantity: String(toNumber(l.received_qty)), bin_id: '' })));
            }).catch((e: unknown) => { if (alive) setError(errorMessage(e, 'ASN not found')); })
            : Promise.resolve();
        Promise.all([warehousesLoaded, loadAsn]).finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [asnId]);

    useEffect(() => {
        if (!warehouseId) { setBins([]); return; }
        let alive = true;
        loadWarehouseBins(warehouseId)
            .then((options) => { if (alive) setBins(options); })
            .catch(() => { if (alive) setBins([]); });
        return () => { alive = false; };
    }, [warehouseId]);

    const update = (key: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    const active = useMemo(() => rows.filter((r) => r.item_id && qty(r.quantity) > 0), [rows]);
    const scanEnabled = useShellBridge()?.isFeatureEnabled?.(HANDLING_UNITS_FLAG) === true;
    const onScan = useCallback(async (code: string) => {
        setError(null);
        try {
            const res = await handlingUnitService.scan(code, warehouseId || undefined);
            if (res.kind === 'hu') { navigate(`/inventory/handling-units/${res.id}`); return; }
            if (res.kind === 'item') {
                setRows((prev) => {
                    const hit = prev.find((r) => r.item_id === res.id);
                    if (hit) return prev.map((r) => (r.key === hit.key ? { ...r, quantity: String(qty(r.quantity) + 1) } : r));
                    return [...prev, { key: `s-${prev.length}-${Date.now()}`, item_id: res.id, name: res.label, quantity: '1', bin_id: '' }];
                });
                return;
            }
            if (res.kind === 'bin') {
                setRows((prev) => {
                    const target = prev.find((r) => r.item_id && qty(r.quantity) > 0 && !r.bin_id);
                    return target ? prev.map((r) => (r.key === target.key ? { ...r, bin_id: res.id } : r)) : prev;
                });
                return;
            }
            setError('Scan a pallet, item or bin here.');
        } catch (e: unknown) {
            setError(errorMessage(e, 'Scan failed'));
        }
    }, [warehouseId, navigate]);
    const scanField = useScanField(onScan);
    const binLabel = (id: string) => bins.find((b) => b.value === id)?.label ?? '-';

    const finish = async () => {
        const moves: PutawayMovePayload[] = active.map((r) => ({
            to_bin_id: r.bin_id,
            item_id: r.item_id,
            quantity: qty(r.quantity),
            ...(asnId ? { asn_id: asnId } : ownerEnabled ? ownerBody(owner) : {}),
        }));
        setSaving(true);
        setError(null);
        try {
            await clientAsnService.putaway({ idempotency_key: idempotencyKey.current, warehouse_id: warehouseId, moves });
            setDone(true);
            navigate(asnId ? `/inventory/client-inbound/${asnId}` : '/inventory/client-inbound');
        } catch (err: unknown) {
            setError(errorMessage(err, 'Putaway failed'));
        } finally {
            setSaving(false);
        }
    };

    const stockColumns: DataTableColumn<Row>[] = [
        {
            key: 'item', header: 'Item', alwaysVisible: true,
            render: (r) => (r.item_id
                ? r.name
                : <ItemSearchSelector value={r.item_id} selectedName={r.name} onSelect={(it) => update(r.key, { item_id: it.id, name: it.name })} />),
        },
        {
            key: 'quantity', header: 'Quantity', align: 'right',
            render: (r) => <TextField name={`qty-${r.key}`} type="number" min="0" step="0.001" aria-label={`Quantity of ${r.name || 'item'}`} value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} />,
        },
    ];
    const binColumns: DataTableColumn<Row>[] = [
        { key: 'item', header: 'Item', alwaysVisible: true, render: (r) => r.name },
        { key: 'quantity', header: 'Quantity', align: 'right', render: (r) => qty(r.quantity) },
        {
            key: 'bin', header: 'Bin',
            render: (r) => (
                <Select name={`bin-${r.key}`} aria-label={`Bin for ${r.name}`} value={r.bin_id}
                    options={[{ value: '', label: 'Select bin...' }, ...bins]} onValueChange={(v) => update(r.key, { bin_id: v })} />
            ),
        },
    ];

    return (
        <WizardPageTemplate
            title={asnNumber ? `Put away ${asnNumber}` : 'Put away'}
            description="Move received stock into bins. The warehouse balance does not change and the client keeps ownership."
            trail={trail}
            loading={loading}
            onCancel={() => navigate(asnId ? `/inventory/client-inbound/${asnId}` : '/inventory/client-inbound')}
            onFinish={finish}
            finishLabel="Confirm putaway"
            finishing={saving || done}
            steps={[
                {
                    id: 'stock',
                    label: 'Stock',
                    content: (
                        <Stack gap="region">
                            <Select label="Warehouse" name="warehouse" value={warehouseId} disabled={!!asnId}
                                options={[{ value: '', label: 'Select...' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                                onValueChange={setWarehouseId} />
                            {ownerEnabled && !asnId && (
                                <OwnerSelect name="owner" label="Stock owner" hint="Leave as own stock unless this is a client's goods." value={owner} onChange={setOwner} />
                            )}
                            {scanEnabled && (
                                <TextField name="scan-code" label="Scan a pallet, item or bin" placeholder="Scan and press Enter"
                                    value={scanField.value} onChange={scanField.onChange} onKeyDown={scanField.onKeyDown} />
                            )}
                            {error && <Alert variant="error">{error}</Alert>}
                            <DataTable
                                columns={stockColumns}
                                rows={rows}
                                rowKey={(r: Row) => r.key}
                                rowActions={(r: Row) => [{ label: 'Remove line', onSelect: () => setRows((prev) => prev.filter((x) => x.key !== r.key)) }]}
                                emptyState={<EmptyState title="No stock to put away yet" />}
                            />
                            <Cluster>
                                <Button type="button" variant="ghost" size="sm"
                                    onClick={() => setRows((prev) => [...prev, { key: `n-${prev.length}-${Date.now()}`, item_id: '', name: '', quantity: '1', bin_id: '' }])}>
                                    + Add line
                                </Button>
                            </Cluster>
                        </Stack>
                    ),
                    validate: () => {
                        if (!warehouseId) return 'Choose the warehouse';
                        return active.length > 0 || 'Add at least one item with a quantity';
                    },
                },
                {
                    id: 'bins',
                    label: 'Bins',
                    description: bins.length === 0 ? 'This warehouse has no bins yet. Add bins under its storage locations first.' : undefined,
                    content: <DataTable columns={binColumns} rows={active} rowKey={(r: Row) => r.key} emptyState={<EmptyState title="Nothing to put away" />} />,
                    validate: () => active.every((r) => !!r.bin_id) || 'Choose a bin for every line',
                },
                {
                    id: 'confirm',
                    label: 'Confirm',
                    content: (
                        <Stack gap="region">
                            <DataTable
                                columns={[
                                    { key: 'item', header: 'Item', alwaysVisible: true, render: (r: Row) => r.name },
                                    { key: 'quantity', header: 'Quantity', align: 'right', render: (r: Row) => qty(r.quantity) },
                                    { key: 'bin', header: 'To bin', render: (r: Row) => binLabel(r.bin_id) },
                                ]}
                                rows={active}
                                rowKey={(r: Row) => r.key}
                            />
                            {error && <Alert variant="error">{error}</Alert>}
                        </Stack>
                    ),
                },
            ]}
        />
    );
};

export default PutawayWizardPage;
