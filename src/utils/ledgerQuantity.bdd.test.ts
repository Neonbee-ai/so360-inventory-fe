import { describe, it, expect } from 'vitest';
import { signedLedgerQuantity, formatLedgerQuantity, physicalStock } from './ledgerQuantity';

// Pulse 25a99c61: Steel Pipe had TRANSFER_IN +150 and an order fulfilment of
// 10 (stored as outbound, quantity 10). The page showed "+10" and 160.

describe('Given a ledger row', () => {
    it('When it is an outbound order fulfilment stored as a positive number Then it counts as negative', () => {
        expect(signedLedgerQuantity({ movement_type: 'outbound', quantity: 10 })).toBe(-10);
    });

    it('When only the legacy "type" field is present Then it is used for the direction', () => {
        expect(signedLedgerQuantity({ type: 'outbound', quantity: 10 })).toBe(-10);
    });

    it('When an outbound row already carries a negative number Then it is not flipped back to positive', () => {
        expect(signedLedgerQuantity({ movement_type: 'outbound', quantity: -10 })).toBe(-10);
    });

    it('When it is a committed reservation Then it counts as stock leaving', () => {
        expect(signedLedgerQuantity({ movement_type: 'reservation_commit', quantity: '4' })).toBe(-4);
    });

    it('When it is inbound Then it counts as positive', () => {
        expect(signedLedgerQuantity({ movement_type: 'inbound', quantity: 150 })).toBe(150);
    });

    it('When it is an adjustment Then its own sign is kept', () => {
        expect(signedLedgerQuantity({ movement_type: 'adjustment', quantity: -3 })).toBe(-3);
        expect(signedLedgerQuantity({ movement_type: 'adjustment', quantity: 3 })).toBe(3);
    });

    it('When the quantity is missing Then it counts as zero', () => {
        expect(signedLedgerQuantity({ movement_type: 'outbound', quantity: null })).toBe(-0);
    });
});

describe('Given the Quantity column', () => {
    it('When stock left Then it shows a minus sign', () => {
        expect(formatLedgerQuantity({ movement_type: 'outbound', quantity: 10 })).toBe('-10');
    });

    it('When stock arrived Then it shows a plus sign', () => {
        expect(formatLedgerQuantity({ movement_type: 'inbound', quantity: 150 })).toBe('+150');
    });

    it('When the quantity is zero Then it shows 0 without a sign', () => {
        expect(formatLedgerQuantity({ movement_type: 'adjustment', quantity: 0 })).toBe('0');
    });
});

describe('Given the Physical Stock card', () => {
    const ledger = [
        { movement_type: 'inbound', quantity: 150 },
        { movement_type: 'outbound', quantity: 10 },
    ];

    it('When the live balance total is known Then it is shown as is', () => {
        expect(physicalStock(137, ledger)).toBe(137);
    });

    it('When the live balance is zero Then zero is shown, not the ledger sum', () => {
        expect(physicalStock(0, ledger)).toBe(0);
    });

    it('When the live balance is unavailable Then the signed ledger sum is shown (140, not 160)', () => {
        expect(physicalStock(null, ledger)).toBe(140);
        expect(physicalStock(undefined, ledger)).toBe(140);
    });
});
