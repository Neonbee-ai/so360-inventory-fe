/**
 * Stock movements store an unsigned quantity on outbound rows: the direction
 * lives in the movement type, not the number (Pulse 25a99c61 — an order
 * fulfilment showed as "+10" and was added to Physical Stock).
 */
const OUTBOUND_TYPES = new Set(['outbound', 'issue', 'reservation_commit']);
const INBOUND_TYPES = new Set(['inbound', 'receipt']);

export interface LedgerRow {
    type?: string | null;
    movement_type?: string | null;
    quantity: number | string | null;
}

/** The quantity with its direction: negative when stock left. */
export function signedLedgerQuantity(row: LedgerRow): number {
    const qty = Number(row.quantity) || 0;
    const kind = String(row.movement_type ?? row.type ?? '').toLowerCase();
    if (OUTBOUND_TYPES.has(kind)) return -Math.abs(qty);
    if (INBOUND_TYPES.has(kind)) return Math.abs(qty);
    return qty;
}

/** "+10", "-10" or "0" for the ledger's Quantity column. */
export function formatLedgerQuantity(row: LedgerRow): string {
    const qty = signedLedgerQuantity(row);
    return qty > 0 ? `+${qty}` : String(qty);
}

/**
 * Physical stock for the item card: the live balance total when known,
 * otherwise the signed sum of the ledger rows on hand.
 */
export function physicalStock(
    balanceTotal: number | null | undefined,
    ledger: LedgerRow[],
): number {
    if (balanceTotal != null && Number.isFinite(Number(balanceTotal))) {
        return Number(balanceTotal);
    }
    return ledger.reduce((acc, row) => acc + signedLedgerQuantity(row), 0);
}
