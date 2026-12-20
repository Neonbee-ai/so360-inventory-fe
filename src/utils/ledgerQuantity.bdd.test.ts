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

describe('Given the movement kind of a ledger row', () => {
    it('When the kind is upper case Then the direction is still recognised', () => {
        expect(signedLedgerQuantity({ movement_type: 'OUTBOUND', quantity: 5 })).toBe(-5);
        expect(signedLedgerQuantity({ movement_type: 'INBOUND', quantity: 5 })).toBe(5);
    });

    it('When both movement_type and legacy type are present Then movement_type wins', () => {
        expect(signedLedgerQuantity({ movement_type: 'inbound', type: 'outbound', quantity: 5 })).toBe(5);
    });

    it('When movement_type is empty Then the legacy type is used', () => {
        expect(signedLedgerQuantity({ movement_type: null, type: 'issue', quantity: 2 })).toBe(-2);
    });

    it('When it is an issue Then it counts as stock leaving', () => {
        expect(signedLedgerQuantity({ movement_type: 'issue', quantity: 7 })).toBe(-7);
    });

    it('When it is a receipt Then it counts as stock arriving', () => {
        expect(signedLedgerQuantity({ movement_type: 'receipt', quantity: 7 })).toBe(7);
    });

    it('When an inbound row carries a negative number Then it is shown as arriving stock', () => {
        expect(signedLedgerQuantity({ movement_type: 'inbound', quantity: -7 })).toBe(7);
    });

    it('When the kind is unknown or absent Then the number keeps its own sign', () => {
        expect(signedLedgerQuantity({ movement_type: 'cycle_count', quantity: -2 })).toBe(-2);
        expect(signedLedgerQuantity({ quantity: 4 })).toBe(4);
        expect(signedLedgerQuantity({ quantity: -4 })).toBe(-4);
    });

    it('When the quantity is not numeric Then it counts as zero', () => {
        expect(signedLedgerQuantity({ movement_type: 'inbound', quantity: 'abc' })).toBe(0);
        expect(signedLedgerQuantity({ movement_type: 'adjustment', quantity: '' })).toBe(0);
    });

    it('When the quantity is a decimal string Then the fraction is kept', () => {
        expect(signedLedgerQuantity({ movement_type: 'outbound', quantity: '2.5' })).toBe(-2.5);
    });
});

describe('Given more Quantity column values', () => {
    it('When an outbound quantity is missing Then it shows 0 without a minus sign', () => {
        expect(formatLedgerQuantity({ movement_type: 'outbound', quantity: null })).toBe('0');
    });

    it('When a fractional quantity left Then the minus sign and the fraction are shown', () => {
        expect(formatLedgerQuantity({ movement_type: 'outbound', quantity: 0.5 })).toBe('-0.5');
    });

    it('When an unknown kind carries a negative number Then it is shown negative', () => {
        expect(formatLedgerQuantity({ movement_type: 'adjustment', quantity: -3 })).toBe('-3');
    });

    it('When a committed reservation is listed Then it shows a minus sign', () => {
        expect(formatLedgerQuantity({ movement_type: 'reservation_commit', quantity: 2 })).toBe('-2');
    });
});

describe('Given more Physical Stock inputs', () => {
    const ledger = [
        { movement_type: 'inbound', quantity: 150 },
        { movement_type: 'outbound', quantity: 10 },
    ];

    it('When the live balance is negative Then the negative figure is shown, not the ledger sum', () => {
        expect(physicalStock(-4, ledger)).toBe(-4);
    });

    it('When the live balance is a numeric string Then it is used as a number', () => {
        expect(physicalStock('137' as unknown as number, ledger)).toBe(137);
    });

    it('When the live balance is not a number Then the signed ledger sum is used', () => {
        expect(physicalStock(NaN, ledger)).toBe(140);
        expect(physicalStock('abc' as unknown as number, ledger)).toBe(140);
        expect(physicalStock(Infinity, ledger)).toBe(140);
    });

    it('When the live balance is unavailable and the ledger is empty Then it is zero', () => {
        expect(physicalStock(null, [])).toBe(0);
    });

    it('When the live balance is unavailable and outbound exceeds inbound Then the sum is negative', () => {
        expect(
            physicalStock(null, [
                { movement_type: 'inbound', quantity: 3 },
                { movement_type: 'outbound', quantity: 8 },
            ]),
        ).toBe(-5);
    });

    it('When the live balance is unavailable and rows carry string quantities Then they are summed numerically', () => {
        expect(
            physicalStock(undefined, [
                { movement_type: 'inbound', quantity: '10' },
                { movement_type: 'outbound', quantity: '2.5' },
            ]),
        ).toBe(7.5);
    });
});
