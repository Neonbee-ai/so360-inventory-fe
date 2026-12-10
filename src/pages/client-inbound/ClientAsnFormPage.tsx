import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Alert, Button, Checkbox, DataTable, DatePicker, EmptyState, FieldGrid, FieldGridItem, FormPageTemplate, FormSection, Select, Stack, TextField,
    type DataTableColumn,
} from '@so360/design-system';
import { clientAsnService, errorMessage, loadWarehouses, type CrossDockShipTo, type WarehouseRef } from '../../services/clientAsnService';
import ItemSearchSelector from '../../components/ItemSearchSelector';
import { OwnerSelect } from '../../components/owner/OwnerSelect';

interface Line { item_id: string; name: string; expected_qty: number; batch_number: string }

const EMPTY_LINE: Line = { item_id: '', name: '', expected_qty: 1, batch_number: '' };
const EMPTY_SHIP_TO: CrossDockShipTo = { name: '', line1: '', city: '' };

const ClientAsnFormPage = () => {
    const navigate = useNavigate();
    const trail = [{ label: 'Client inbound', to: '/client-inbound', onClick: () => navigate('/client-inbound') }];
    const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
    const [form, setForm] = useState({ owner: '', warehouse: '', client_reference: '', carrier_name: '', expected_at: '', notes: '', is_cross_dock: false });
    const [shipTo, setShipTo] = useState<CrossDockShipTo>(EMPTY_SHIP_TO);
    const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        loadWarehouses().then(setWarehouses).catch(() => setWarehouses([]));
    }, []);

    const updateLine = (i: number, patch: Partial<Line>) =>
        setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
    const complete = lines.filter((l) => l.item_id && l.expected_qty > 0);
    const setShip = (patch: Partial<CrossDockShipTo>) => setShipTo((p) => ({ ...p, ...patch }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.owner) { setError('Choose the client these goods belong to'); return; }
        if (!form.warehouse) { setError('Choose the receiving warehouse'); return; }
        if (complete.length === 0) { setError('Add at least one item'); return; }
        if (form.is_cross_dock && (!shipTo.name.trim() || !shipTo.line1.trim() || !shipTo.city.trim() || !(shipTo.country ?? '').trim())) {
            setError('A cross-dock ASN needs a ship-to name, address, city and country');
            return;
        }
        if (form.is_cross_dock && (shipTo.country ?? '').trim().length > 120) { setError('Country must be 120 characters or fewer'); return; }
        setSubmitting(true);
        setError(null);
        try {
            const created = await clientAsnService.create({
                owner_customer_id: form.owner,
                warehouse_id: form.warehouse,
                client_reference: form.client_reference.trim() || undefined,
                carrier_name: form.carrier_name.trim() || undefined,
                expected_at: form.expected_at || undefined,
                notes: form.notes.trim() || undefined,
                is_cross_dock: form.is_cross_dock || undefined,
                cross_dock_ship_to: form.is_cross_dock ? shipTo : undefined,
                lines: complete.map((l) => ({
                    item_id: l.item_id,
                    expected_qty: l.expected_qty,
                    ...(l.batch_number.trim() ? { batch_number: l.batch_number.trim() } : {}),
                })),
            });
            navigate(`/client-inbound/${created.id}`);
        } catch (err: unknown) {
            setError(errorMessage(err, 'Failed to create ASN'));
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
                    ? l.name
                    : <ItemSearchSelector value={l.item_id} selectedName={l.name} onSelect={(it) => updateLine(i, { item_id: it.id, name: it.name })} />;
            },
        },
        {
            key: 'batch', header: 'Batch (optional)',
            render: (l) => (
                <TextField name="batch_number" aria-label="Batch number" value={l.batch_number}
                    onChange={(e) => updateLine(lines.indexOf(l), { batch_number: e.target.value })} />
            ),
        },
        {
            key: 'expected_qty', header: 'Expected quantity', align: 'right',
            render: (l) => (
                <TextField name="expected_qty" type="number" min="0.0001" step="0.001" aria-label="Expected quantity" value={l.expected_qty}
                    onChange={(e) => updateLine(lines.indexOf(l), { expected_qty: parseFloat(e.target.value) || 0 })} />
            ),
        },
    ];

    return (
        <FormPageTemplate
            title="New ASN"
            description="Tell the warehouse what a client is sending. Stock is only booked when you receive it."
            trail={trail}
            onCancel={() => navigate('/client-inbound')}
            primaryAction={<Button type="submit" form="client-asn-form" loading={submitting} disabled={submitting || complete.length === 0}>Create ASN</Button>}
        >
            <form id="client-asn-form" onSubmit={submit}>
                <Stack gap="region">
                    <FormSection title="Shipment">
                        <FieldGrid columns={2}>
                            <FieldGridItem>
                                <OwnerSelect
                                    name="owner"
                                    label="Client"
                                    hint="The stock stays owned by this client."
                                    value={form.owner}
                                    includeOwn={false}
                                    clearable={false}
                                    onChange={(o) => setForm((p) => ({ ...p, owner: o }))}
                                />
                            </FieldGridItem>
                            <FieldGridItem>
                                <Select label="Receiving warehouse" name="warehouse" value={form.warehouse}
                                    options={[{ value: '', label: 'Select...' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                                    onValueChange={(v) => setForm((p) => ({ ...p, warehouse: v }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <TextField label="Client reference" name="client_reference" value={form.client_reference}
                                    onChange={(e) => setForm((p) => ({ ...p, client_reference: e.target.value }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <TextField label="Carrier" name="carrier_name" value={form.carrier_name}
                                    onChange={(e) => setForm((p) => ({ ...p, carrier_name: e.target.value }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <DatePicker label="Expected arrival" name="expected_at" value={form.expected_at}
                                    onChange={(v) => setForm((p) => ({ ...p, expected_at: v }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <TextField label="Notes" name="notes" value={form.notes}
                                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <Checkbox name="is_cross_dock" label="Cross-dock" description="Skip putaway and raise the outbound order as soon as the goods are received."
                                    checked={form.is_cross_dock} onChange={(e) => setForm((p) => ({ ...p, is_cross_dock: e.target.checked }))} />
                            </FieldGridItem>
                        </FieldGrid>
                    </FormSection>
                    {form.is_cross_dock && (
                        <FormSection title="Ship to">
                            <FieldGrid columns={2}>
                                <FieldGridItem><TextField label="Name" name="ship_name" required value={shipTo.name} onChange={(e) => setShip({ name: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="Phone" name="ship_phone" value={shipTo.phone ?? ''} onChange={(e) => setShip({ phone: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="Address line 1" name="ship_line1" required value={shipTo.line1} onChange={(e) => setShip({ line1: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="Address line 2" name="ship_line2" value={shipTo.line2 ?? ''} onChange={(e) => setShip({ line2: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="City" name="ship_city" required value={shipTo.city} onChange={(e) => setShip({ city: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="State" name="ship_state" value={shipTo.state ?? ''} onChange={(e) => setShip({ state: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="Postcode" name="ship_postcode" value={shipTo.postcode ?? ''} onChange={(e) => setShip({ postcode: e.target.value })} /></FieldGridItem>
                                <FieldGridItem><TextField label="Country" name="ship_country" required value={shipTo.country ?? ''} onChange={(e) => setShip({ country: e.target.value })} /></FieldGridItem>
                            </FieldGrid>
                        </FormSection>
                    )}
                    <FormSection title="Expected items">
                        <DataTable
                            columns={columns}
                            rows={lines}
                            rowKey={(l) => String(lines.indexOf(l))}
                            rowActions={(l) => [{ label: 'Remove line', onSelect: () => setLines((prev) => prev.filter((x) => x !== l)) }]}
                            emptyState={<EmptyState title="No items yet" action={{ label: 'Add line', onClick: () => setLines([{ ...EMPTY_LINE }]) }} />}
                            footer={<Button type="button" variant="ghost" size="sm" onClick={() => setLines((p) => [...p, { ...EMPTY_LINE }])}>+ Add line</Button>}
                        />
                    </FormSection>
                    {error && <Alert variant="error">{error}</Alert>}
                </Stack>
            </form>
        </FormPageTemplate>
    );
};

export default ClientAsnFormPage;
