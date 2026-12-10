import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShellBridge, useVocabulary } from '@so360/shell-context';
import {
    Alert, Button, DataTable, DatePicker, EmptyState, FieldGrid, FieldGridItem, FormPageTemplate, FormSection, Select, Stack, TextField,
    type DataTableColumn,
} from '@so360/design-system';
import { inventoryService } from '../../services/inventoryService';
import { stockTransferService } from '../../services/stockTransferService';
import ItemSearchSelector from '../../components/ItemSearchSelector';
import { OwnerSelect } from '../../components/owner/OwnerSelect';
import { isClientOwnedStockEnabled, ownerBody } from '../../utils/clientOwnedStock';

interface Line { item_id: string; name: string; quantity: number }

const TransferFormPage = () => {
    const navigate = useNavigate();
    const { t } = useVocabulary();
    const ownerEnabled = isClientOwnedStockEnabled(useShellBridge());
    const trail = [{ label: t('transfers', 'Transfers'), to: '/transfers', onClick: () => navigate('/transfers') }];
    const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
    const [form, setForm] = useState({ from: '', to: '', expected_at: '', reference: '', notes: '', owner: '' });
    const [lines, setLines] = useState<Line[]>([{ item_id: '', name: '', quantity: 1 }]);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        inventoryService.getLocations().then((res: any) => {
            setWarehouses(Array.isArray(res) ? res : (res?.data || res?.warehouses || []));
        }).catch(() => setWarehouses([]));
    }, []);

    const updateLine = (i: number, patch: Partial<Line>) =>
        setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
    const complete = lines.filter((l) => l.item_id && l.quantity > 0);
    const options = warehouses.map((w) => ({ value: w.id, label: w.name }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.from || !form.to) { setError('Choose a source and destination warehouse'); return; }
        if (form.from === form.to) { setError('Source and destination must differ'); return; }
        if (complete.length === 0) { setError('Add at least one item'); return; }
        setSubmitting(true);
        setError(null);
        try {
            const created = await stockTransferService.createDraft({
                from_warehouse_id: form.from,
                to_warehouse_id: form.to,
                expected_at: form.expected_at || undefined,
                reference: form.reference || undefined,
                notes: form.notes || undefined,
                ...(ownerEnabled ? ownerBody(form.owner) : {}),
                lines: complete.map((l) => ({ item_id: l.item_id, quantity: l.quantity })),
            });
            navigate(`/transfers/${created.id}`);
        } catch (err: any) {
            setError(err?.message || 'Failed to create transfer');
        } finally {
            setSubmitting(false);
        }
    };

    const columns: DataTableColumn<Line>[] = [
        {
            key: 'item', header: 'Item', alwaysVisible: true,
            render: (l) => {
                const i = lines.indexOf(l);
                return l.item_id
                    ? <span>{l.name}</span>
                    : <ItemSearchSelector value={l.item_id} selectedName={l.name} onSelect={(it) => updateLine(i, { item_id: it.id, name: it.name })} />;
            },
        },
        {
            key: 'quantity', header: 'Quantity', align: 'right',
            render: (l) => (
                <TextField name="quantity" type="number" min="0.001" step="0.001" aria-label="Quantity" value={l.quantity}
                    onChange={(e) => updateLine(lines.indexOf(l), { quantity: parseFloat(e.target.value) || 0 })} />
            ),
        },
    ];

    return (
        <FormPageTemplate
            title={`New ${t('transfer', 'transfer').toLowerCase()}`}
            description="Create a draft. Stock only moves when you ship it."
            trail={trail}
            onCancel={() => navigate('/transfers')}
            primaryAction={<Button type="submit" form="transfer-form" loading={submitting} disabled={submitting || complete.length === 0}>Create draft</Button>}
        >
            <form id="transfer-form" onSubmit={submit}>
                <Stack gap="region">
                    <FormSection title="Route">
                        <FieldGrid columns={2}>
                            <FieldGridItem>
                                <Select label="From warehouse" name="from" value={form.from} options={[{ value: '', label: 'Select...' }, ...options]}
                                    onValueChange={(v) => setForm((p) => ({ ...p, from: v }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <Select label="To warehouse" name="to" value={form.to} options={[{ value: '', label: 'Select...' }, ...options.filter((o) => o.value !== form.from)]}
                                    onValueChange={(v) => setForm((p) => ({ ...p, to: v }))} />
                            </FieldGridItem>
                            {ownerEnabled && (
                                <FieldGridItem>
                                    <OwnerSelect
                                        name="owner"
                                        label="Stock owner"
                                        hint="Leave as own stock unless this moves a client's goods."
                                        value={form.owner}
                                        onChange={(o) => setForm((p) => ({ ...p, owner: o }))}
                                    />
                                </FieldGridItem>
                            )}
                            <FieldGridItem>
                                <DatePicker label="Expected arrival" name="expected_at" value={form.expected_at} onChange={(v) => setForm((p) => ({ ...p, expected_at: v }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <TextField label="Reference" name="reference" value={form.reference} onChange={(e) => setForm((p) => ({ ...p, reference: e.target.value }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <TextField label="Notes" name="notes" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
                            </FieldGridItem>
                        </FieldGrid>
                    </FormSection>
                    <FormSection title="Items">
                        <DataTable
                            columns={columns}
                            rows={lines}
                            rowKey={(l) => String(lines.indexOf(l))}
                            rowActions={(l) => [{ label: 'Remove line', onSelect: () => setLines((prev) => prev.filter((x) => x !== l)) }]}
                            emptyState={<EmptyState title="No items yet" action={{ label: 'Add line', onClick: () => setLines([{ item_id: '', name: '', quantity: 1 }]) }} />}
                            footer={<Button type="button" variant="ghost" size="sm" onClick={() => setLines((p) => [...p, { item_id: '', name: '', quantity: 1 }])}>+ Add line</Button>}
                        />
                    </FormSection>
                    {error && <Alert variant="error">{error}</Alert>}
                </Stack>
            </form>
        </FormPageTemplate>
    );
};

export default TransferFormPage;
