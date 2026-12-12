import React, { useEffect, useMemo, useState } from 'react';
import { Alert, DataTable, FormSection, MultiSelect, Skeleton, TextField } from '@so360/design-system';
import { stockTransferService, type TransferLine } from '../../services/stockTransferService';
import { inTransitBatches, inTransitSerials, isTracked, type BatchOption, type LineTrackingDraft } from './transferTracking';

interface FieldsProps {
    line: TransferLine;
    draft: LineTrackingDraft;
    serialOptions: string[];
    batchOptions: BatchOption[];
    onChange: (next: LineTrackingDraft) => void;
}

/** Serial picker or batch quantity table for one tracked transfer line. */
export const TransferTrackingFields: React.FC<FieldsProps> = ({ line, draft, serialOptions, batchOptions, onChange }) => {
    const name = line.item?.name ?? line.item_id;
    return (
        <FormSection title={name}>
            {line.tracking_mode === 'serial' && (
                <MultiSelect
                    name={`serials-${line.id}`}
                    label="Serial numbers"
                    options={serialOptions.map((sn) => ({ value: sn, label: sn }))}
                    value={draft.serials}
                    onChange={(serials) => onChange({ ...draft, serials })}
                    emptyText="No serial numbers available"
                />
            )}
            {line.tracking_mode === 'batch' && (
                <DataTable
                    columns={[
                        { key: 'batch', header: 'Batch', alwaysVisible: true, render: (b: BatchOption) => b.batch_number ?? b.batch_id },
                        { key: 'available', header: 'Available', align: 'right', render: (b: BatchOption) => b.available },
                        { key: 'quantity', header: 'Quantity', align: 'right', render: (b: BatchOption) => (
                            <TextField
                                name={`batch-${line.id}-${b.batch_id}`}
                                type="number"
                                min="0"
                                max={b.available}
                                step="0.001"
                                aria-label={`Quantity from batch ${b.batch_number ?? ''} for ${name}`}
                                value={draft.batchQty[b.batch_id] ?? ''}
                                onChange={(e) => onChange({ ...draft, batchQty: { ...draft.batchQty, [b.batch_id]: e.target.value } })}
                            />
                        ) },
                    ]}
                    rows={batchOptions}
                    rowKey={(b: BatchOption) => b.batch_id}
                />
            )}
        </FormSection>
    );
};

export interface ShipOptions {
    serials: Record<string, string[]>;
    batches: Record<string, BatchOption[]>;
}

/** Loads the serials / batches in stock at the source warehouse for every tracked line (ship dialog). */
export const useShipOptions = (lines: TransferLine[] | undefined, fromWarehouseId: string | undefined, open: boolean) => {
    const [options, setOptions] = useState<ShipOptions>({ serials: {}, batches: {} });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const trackedLines = useMemo(() => (lines ?? []).filter(isTracked), [lines]);

    useEffect(() => {
        if (!open || !fromWarehouseId || trackedLines.length === 0) return undefined;
        let cancelled = false;
        setLoading(true);
        setError(null);
        Promise.all(trackedLines.map((l) => stockTransferService.availableTracking(l.item_id, fromWarehouseId)))
            .then((results) => {
                if (cancelled) return;
                const next: ShipOptions = { serials: {}, batches: {} };
                trackedLines.forEach((l, i) => {
                    next.serials[l.id] = results[i].serials.map((s) => s.serial_number);
                    next.batches[l.id] = results[i].batches.map((b) => ({
                        batch_id: b.batch_id, batch_number: b.batch_number, available: b.available,
                    }));
                });
                setOptions(next);
            })
            .catch((e: Error) => { if (!cancelled) setError(e.message || 'Could not load serials and batches'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [open, trackedLines, fromWarehouseId]);

    return { options, loading, error, trackedLines };
};

interface ShipSectionProps {
    lines: TransferLine[];
    options: ShipOptions;
    loading: boolean;
    error: string | null;
    drafts: Record<string, LineTrackingDraft>;
    onChange: (lineId: string, next: LineTrackingDraft) => void;
}

/** Body of the ship dialog: one picker per tracked line, with loading and error states. */
export const ShipTrackingSection: React.FC<ShipSectionProps> = ({ lines, options, loading, error, drafts, onChange }) => {
    if (loading) return <Skeleton.Form />;
    if (error) return <Alert variant="error">{error}</Alert>;
    return (
        <>
            {lines.map((l) => (
                <TransferTrackingFields
                    key={l.id}
                    line={l}
                    draft={drafts[l.id] ?? { serials: [], batchQty: {} }}
                    serialOptions={options.serials[l.id] ?? []}
                    batchOptions={options.batches[l.id] ?? []}
                    onChange={(next) => onChange(l.id, next)}
                />
            ))}
        </>
    );
};

/** Serial numbers and batches still in transit on a line (receive dialog options). */
export const receiveOptionsFor = (line: TransferLine) => ({
    serialOptions: inTransitSerials(line),
    batchOptions: inTransitBatches(line),
});
