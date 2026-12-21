import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    Alert, Badge, Button, Card, Cluster, DataTable, DescriptionList, DetailPageTemplate, EmptyState, Select, Stack, TextField, useConfirm,
} from '@so360/design-system';
import {
    errorMessage, loadWarehouseBins, loadWarehouses, type BinOption, type WarehouseRef,
} from '../../services/clientAsnService';
import { handlingUnitService, type HandlingUnit, type HandlingUnitDetail, type HuContent } from '../../services/handlingUnitService';
import { useScanField } from '../../hooks/useScanField';
import { useOwnerNames } from '../../hooks/useOwnerNames';
import { useInventoryFormatters } from '../../utils/formatters';
import { newIdempotencyKey } from '../transfers/transferStatus';
import { HU_STATUS, HU_TYPE_LABEL } from './handlingUnitStatus';

interface Pending { item_id: string; label: string; batch_id?: string; serial_id?: string }

const toQty = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const dim = (v: number | string | null): string => (v === null || v === undefined || v === '' ? '-' : String(Number(v)));

const HandlingUnitDetailPage = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const [confirm, confirmDialog] = useConfirm();
    const [hu, setHu] = useState<HandlingUnitDetail | null>(null);
    const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
    const [bins, setBins] = useState<BinOption[]>([]);
    const [targetWarehouse, setTargetWarehouse] = useState('');
    const [targetBin, setTargetBin] = useState('');
    const [pending, setPending] = useState<Pending | null>(null);
    const [packQty, setPackQty] = useState('1');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const moveKey = useRef(newIdempotencyKey());
    const pickKey = useRef(newIdempotencyKey());
    const ownerNames = useOwnerNames([hu?.owner_customer_id], true);

    const trail = [{ label: 'Handling units', to: '/inventory/handling-units', onClick: () => navigate('/inventory/handling-units') }];

    const load = useCallback(async () => {
        try {
            const row = await handlingUnitService.get(id);
            setHu(row);
            setTargetWarehouse((prev) => prev || row.warehouse_id || '');
            setError(null);
        } catch (e: unknown) {
            setError(errorMessage(e, 'Handling unit not found'));
        } finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => { loadWarehouses().then(setWarehouses).catch(() => setWarehouses([])); }, []);
    useEffect(() => {
        if (!targetWarehouse) { setBins([]); return; }
        let alive = true;
        loadWarehouseBins(targetWarehouse).then((o) => { if (alive) setBins(o); }).catch(() => { if (alive) setBins([]); });
        return () => { alive = false; };
    }, [targetWarehouse]);

    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        try {
            await fn();
            await load();
        } catch (e: unknown) {
            setError(errorMessage(e, 'Action failed'));
        } finally {
            setBusy(false);
        }
    };

    const onContentScan = useCallback(async (code: string) => {
        setError(null);
        try {
            const res = await handlingUnitService.scan(code, hu?.warehouse_id ?? undefined);
            if (res.kind === 'item') setPending({ item_id: res.id, label: res.label });
            else if (res.kind === 'batch') setPending({ item_id: String(res.data.item_id), label: `Batch ${res.label}`, batch_id: res.id });
            else if (res.kind === 'serial') { setPending({ item_id: String(res.data.item_id), label: `Serial ${res.label}`, serial_id: res.id }); setPackQty('1'); }
            else if (res.kind === 'hu') {
                await handlingUnitService.update(res.id, { parent_hu_id: id });
                await load();
            } else setError('Scan an item, serial, batch or a pallet or carton to nest.');
        } catch (e: unknown) {
            setError(errorMessage(e, 'Scan failed'));
        }
    }, [hu?.warehouse_id, id, load]);
    const onBinScan = useCallback(async (code: string) => {
        setError(null);
        try {
            const res = await handlingUnitService.scan(code, targetWarehouse || undefined);
            if (res.kind !== 'bin') { setError('Scan a bin label here.'); return; }
            const wh = typeof res.data.warehouse_id === 'string' ? res.data.warehouse_id : '';
            if (wh && wh !== targetWarehouse) setTargetWarehouse(wh);
            setTargetBin(res.id);
        } catch (e: unknown) {
            setError(errorMessage(e, 'Scan failed'));
        }
    }, [targetWarehouse]);
    const contentScan = useScanField(onContentScan);
    const binScan = useScanField(onBinScan);

    if (loading) return <DetailPageTemplate title="Loading handling unit" trail={trail} loading />;
    if (!hu) {
        return (
            <DetailPageTemplate title="Handling unit" trail={trail}>
                <EmptyState title={error || 'Handling unit not found'} action={{ label: 'Back to handling units', onClick: () => navigate('/inventory/handling-units') }} />
            </DetailPageTemplate>
        );
    }

    const st = HU_STATUS[hu.status];
    const editable = hu.status === 'open' && !hu.bin_id;
    const placeable = (hu.status === 'closed' || hu.status === 'in_stock') && !hu.parent_hu_id;
    const addPending = () => {
        if (!pending) return;
        const quantity = toQty(packQty);
        run(async () => {
            await handlingUnitService.pack(hu.id, {
                item_id: pending.item_id,
                quantity,
                ...(pending.batch_id ? { batch_id: pending.batch_id } : {}),
                ...(pending.serial_id ? { serial_ids: [pending.serial_id] } : {}),
            });
            setPending(null);
            setPackQty('1');
        });
    };
    const close = () => run(() => handlingUnitService.close(hu.id));
    const move = () => run(async () => {
        await handlingUnitService.move(hu.id, {
            idempotency_key: moveKey.current,
            to_bin_id: targetBin,
            ...(targetWarehouse && targetWarehouse !== hu.warehouse_id ? { to_warehouse_id: targetWarehouse } : {}),
        });
        moveKey.current = newIdempotencyKey();
        setTargetBin('');
    });
    const pick = () => run(() => handlingUnitService.pick(hu.id, pickKey.current));
    const voidUnit = async () => {
        if (await confirm({ title: 'Void handling unit', message: 'The code stays reserved and cannot be reused.', confirmLabel: 'Void unit', intent: 'danger' })) {
            run(() => handlingUnitService.voidUnit(hu.id));
        }
    };

    const hasContent = hu.contents.length > 0 || hu.children.length > 0;
    const primaryAction =
        hu.status === 'open' ? <Button onClick={close} loading={busy} disabled={!hasContent}>Close unit</Button>
        : hu.status === 'in_stock' && !hu.parent_hu_id ? <Button onClick={pick} loading={busy}>Pick</Button>
        : undefined;
    const overflowActions = hu.status === 'open' || hu.status === 'closed' ? [{ label: 'Void unit', danger: true, onSelect: voidUnit }] : [];

    return (
        <DetailPageTemplate
            title={hu.code}
            trail={trail}
            status={<Badge tone={st.tone}>{st.label}</Badge>}
            primaryAction={primaryAction}
            overflowActions={overflowActions}
            sidePanel={
                <Stack gap="region">
                    <Card title="Unit">
                        <DescriptionList
                            columns={1}
                            items={[
                                { label: 'Type', value: HU_TYPE_LABEL[hu.hu_type] },
                                { label: 'Owner', value: hu.owner_customer_id ? ownerNames[hu.owner_customer_id] ?? 'Client' : 'Own stock' },
                                { label: 'Warehouse', value: warehouses.find((w) => w.id === hu.warehouse_id)?.name ?? '-' },
                                { label: 'Bin', value: hu.bin_code ?? '-' },
                                { label: 'Inside', value: hu.parent_code ?? '-' },
                            ]}
                        />
                    </Card>
                    <Card title="Size">
                        <DescriptionList
                            columns={1}
                            items={[
                                { label: 'Gross weight (kg)', value: dim(hu.gross_weight_kg) },
                                { label: 'Length (cm)', value: dim(hu.length_cm) },
                                { label: 'Width (cm)', value: dim(hu.width_cm) },
                                { label: 'Height (cm)', value: dim(hu.height_cm) },
                                { label: 'Created', value: formatters.formatDateTime(hu.created_at) },
                            ]}
                        />
                    </Card>
                </Stack>
            }
        >
            {error && <Alert variant="error">{error}</Alert>}
            {editable && (
                <Card title="Add contents">
                    <Stack gap="default">
                        <TextField
                            name="scan-content"
                            label="Scan item, serial, batch or a carton to nest"
                            placeholder="Scan and press Enter"
                            autoFocus
                            value={contentScan.value}
                            onChange={contentScan.onChange}
                            onKeyDown={contentScan.onKeyDown}
                        />
                        {pending && (
                            <Cluster>
                                <Badge tone="info">{pending.label}</Badge>
                                <TextField name="pack-qty" type="number" min="0" step="0.001" aria-label="Quantity to add" value={packQty}
                                    disabled={!!pending.serial_id} onChange={(e) => setPackQty(e.target.value)} />
                                <Button onClick={addPending} loading={busy} disabled={toQty(packQty) === 0}>Add</Button>
                                <Button variant="ghost" onClick={() => setPending(null)}>Clear</Button>
                            </Cluster>
                        )}
                    </Stack>
                </Card>
            )}
            <Card title="Contents">
                <DataTable
                    columns={[
                        { key: 'item', header: 'Item', alwaysVisible: true, render: (c: HuContent) => c.item?.name ?? c.item_id },
                        { key: 'sku', header: 'SKU', hideBelow: 'expanded', render: (c: HuContent) => c.item?.sku ?? '-' },
                        { key: 'batch', header: 'Batch', hideBelow: 'expanded', render: (c: HuContent) => (c.batch_id ? 'Yes' : '-') },
                        { key: 'serials', header: 'Serials', hideBelow: 'expanded', align: 'right', render: (c: HuContent) => c.serial_ids?.length ?? 0 },
                        { key: 'quantity', header: 'Quantity', align: 'right', render: (c: HuContent) => Number(c.quantity) },
                    ]}
                    rows={hu.contents}
                    rowKey={(c: HuContent) => c.id}
                    rowActions={editable ? (c: HuContent) => [{ label: 'Remove', danger: true, onSelect: () => run(() => handlingUnitService.unpack(hu.id, c.id)) }] : undefined}
                    emptyState={<EmptyState title="No contents yet" />}
                />
            </Card>
            {hu.children.length > 0 && (
                <Card title="Nested units">
                    <DataTable
                        columns={[
                            { key: 'code', header: 'Code', alwaysVisible: true, render: (c: HandlingUnit) => c.code },
                            { key: 'type', header: 'Type', render: (c: HandlingUnit) => HU_TYPE_LABEL[c.hu_type] },
                            { key: 'status', header: 'Status', render: (c: HandlingUnit) => <Badge tone={HU_STATUS[c.status].tone}>{HU_STATUS[c.status].label}</Badge> },
                        ]}
                        rows={hu.children}
                        rowKey={(c: HandlingUnit) => c.id}
                        onRowClick={(c: HandlingUnit) => navigate(`/inventory/handling-units/${c.id}`)}
                    />
                </Card>
            )}
            {placeable && (
                <Card title={hu.bin_id ? 'Move to another bin' : 'Put away'}>
                    <Stack gap="default">
                        <TextField
                            name="scan-bin"
                            label="Scan the destination bin"
                            placeholder="Scan and press Enter"
                            value={binScan.value}
                            onChange={binScan.onChange}
                            onKeyDown={binScan.onKeyDown}
                        />
                        <Select label="Warehouse" name="target-warehouse" value={targetWarehouse}
                            options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                            onValueChange={(v) => { setTargetWarehouse(v); setTargetBin(''); }} />
                        <Select label="Bin" name="target-bin" value={targetBin}
                            options={[{ value: '', label: bins.length ? 'Select bin...' : 'No bins in this warehouse' }, ...bins]}
                            onValueChange={setTargetBin} />
                        <Cluster>
                            <Button onClick={move} loading={busy} disabled={!targetBin}>{hu.bin_id ? 'Move unit' : 'Put away unit'}</Button>
                        </Cluster>
                    </Stack>
                </Card>
            )}
            {confirmDialog}
        </DetailPageTemplate>
    );
};

export default HandlingUnitDetailPage;
