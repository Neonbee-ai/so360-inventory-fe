import type { TrackingSelection, TransferLine } from '../../services/stockTransferService';

/** What the user has picked for one tracked transfer line. */
export interface LineTrackingDraft {
    serials: string[];
    /** batch_id -> quantity text */
    batchQty: Record<string, string>;
}

export interface BatchOption {
    batch_id: string;
    batch_number: string | null;
    available: number;
}

export const emptyDraft = (): LineTrackingDraft => ({ serials: [], batchQty: {} });

export const isTracked = (line: TransferLine): boolean =>
    line.tracking_mode === 'serial' || line.tracking_mode === 'batch';

const isOpen = (r: { quantity: number; quantity_received: number; quantity_returned: number }) =>
    r.quantity - r.quantity_received - r.quantity_returned > 0;

/** Serial numbers still in transit on this line. */
export const inTransitSerials = (line: TransferLine): string[] =>
    (line.tracking ?? [])
        .filter((r) => r.serial_number && isOpen(r))
        .map((r) => r.serial_number as string);

/** Batches still in transit on this line, with the quantity left. */
export const inTransitBatches = (line: TransferLine): BatchOption[] =>
    (line.tracking ?? [])
        .filter((r) => r.batch_id && isOpen(r))
        .map((r) => ({
            batch_id: r.batch_id as string,
            batch_number: r.batch_number,
            available: r.quantity - r.quantity_received - r.quantity_returned,
        }));

/** Receive dialog default: everything still in transit is selected. */
export const receiveDraft = (line: TransferLine): LineTrackingDraft => ({
    serials: inTransitSerials(line),
    batchQty: Object.fromEntries(inTransitBatches(line).map((b) => [b.batch_id, String(b.available)])),
});

const parsedBatches = (draft: LineTrackingDraft) =>
    Object.entries(draft.batchQty)
        .map(([batch_id, text]) => ({ batch_id, quantity: parseFloat(text) || 0 }))
        .filter((b) => b.quantity > 0);

/** Serial numbers / batches to send for a line; empty object for untracked lines. */
export const selectionFor = (line: TransferLine, draft: LineTrackingDraft): TrackingSelection => {
    if (line.tracking_mode === 'serial') return { serial_numbers: draft.serials };
    if (line.tracking_mode === 'batch') return { batches: parsedBatches(draft) };
    return {};
};

/**
 * Mirrors the BE checks (SERIALS_REQUIRED, SERIAL_COUNT_MISMATCH, BATCH_REQUIRED,
 * BATCH_INSUFFICIENT, BATCH_QTY_MISMATCH). Returns the message to show or null.
 */
export const validateLineTracking = (
    line: TransferLine,
    quantity: number,
    draft: LineTrackingDraft,
    batchOptions: BatchOption[],
): string | null => {
    const name = line.item?.name ?? 'this item';
    if (line.tracking_mode === 'serial') {
        if (draft.serials.length === 0) return `Select the serial numbers for ${name}`;
        if (!Number.isInteger(quantity) || draft.serials.length !== quantity) {
            return `Select exactly ${quantity} serial number${quantity === 1 ? '' : 's'} for ${name}`;
        }
        return null;
    }
    if (line.tracking_mode === 'batch') {
        const picked = parsedBatches(draft);
        if (picked.length === 0) return `Enter a batch and quantity for ${name}`;
        for (const b of picked) {
            const opt = batchOptions.find((o) => o.batch_id === b.batch_id);
            if (!opt || b.quantity > opt.available) {
                const label = opt?.batch_number ? `Batch ${opt.batch_number}` : 'Batch';
                return `${label} has only ${opt?.available ?? 0} available for ${name}`;
            }
        }
        const total = picked.reduce((sum, b) => sum + b.quantity, 0);
        if (Math.abs(total - quantity) > 1e-9) return `Batch quantities must add up to ${quantity} for ${name}`;
    }
    return null;
};
