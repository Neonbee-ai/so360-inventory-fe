import React, { useState } from 'react';
import { Alert, Button, Cluster, DatePicker, Drawer, Select, Stack, TextField } from '@so360/design-system';
import { stockCountService } from '../../services/stockCountService';
import { OwnerSelect } from '../../components/owner/OwnerSelect';
import { errorMessage } from '../../utils/apiError';
import { ownerBody } from '../../utils/clientOwnedStock';
import type { StockCount } from '../../utils/stockCounts';
import type { WarehouseOption } from './useWarehouseNames';

interface Props {
    open: boolean;
    onClose: () => void;
    onCreated: (count: StockCount) => void;
    warehouses: WarehouseOption[];
    /** Show the owner picker (client-owned stock flag). */
    ownerEnabled: boolean;
}

/** New count: warehouse (+ owner when client-owned stock is on). Expected quantities are captured by the BE. */
export const StockCountCreateDrawer = ({ open, onClose, onCreated, warehouses, ownerEnabled }: Props) => {
    const [warehouseId, setWarehouseId] = useState('');
    const [owner, setOwner] = useState('');
    const [countDate, setCountDate] = useState('');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const submit = async () => {
        if (!warehouseId) { setError('Choose the warehouse to count'); return; }
        setSaving(true);
        setError('');
        try {
            const created = await stockCountService.create({
                warehouse_id: warehouseId,
                ...(countDate ? { count_date: countDate } : {}),
                ...(notes.trim() ? { notes: notes.trim() } : {}),
                ...(ownerEnabled ? ownerBody(owner) : {}),
            });
            setWarehouseId(''); setOwner(''); setCountDate(''); setNotes('');
            onCreated(created);
        } catch (e: unknown) {
            setError(errorMessage(e, 'Failed to start the count'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Drawer
            isOpen={open}
            onClose={onClose}
            title="New stock count"
            subtitle="Expected quantities are taken from current stock."
            size="form"
            footer={
                <Cluster justify="end">
                    <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} loading={saving} disabled={saving}>Start count</Button>
                </Cluster>
            }
        >
            <Stack gap="default">
                {error && <Alert variant="error">{error}</Alert>}
                <Select
                    name="count-warehouse"
                    label="Warehouse"
                    required
                    value={warehouseId}
                    options={[{ value: '', label: 'Select...' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                    onValueChange={setWarehouseId}
                />
                {ownerEnabled && (
                    <OwnerSelect
                        name="count-owner"
                        label="Stock owner"
                        hint="Count one owner's stock at a time. Leave as own stock for the tenant's goods."
                        value={owner}
                        onChange={setOwner}
                    />
                )}
                <DatePicker name="count-date" label="Count date" value={countDate} onChange={setCountDate} />
                <TextField name="count-notes" label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Stack>
        </Drawer>
    );
};
