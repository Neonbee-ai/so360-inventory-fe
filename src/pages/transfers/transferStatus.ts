import type { BadgeTone } from '@so360/design-system';
import type { TransferStatus } from '../../services/stockTransferService';

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; tone: BadgeTone }> = {
    draft: { label: 'Draft', tone: 'neutral' },
    in_transit: { label: 'In transit', tone: 'warning' },
    received: { label: 'Received', tone: 'success' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** One key per user intent so a double-click or retry replays instead of repeating. */
export const newIdempotencyKey = (): string =>
    (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
