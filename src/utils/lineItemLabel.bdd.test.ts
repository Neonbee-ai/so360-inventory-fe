import { describe, it, expect } from 'vitest';
import { lineItemLabel, UNRESOLVED_ITEM_LABEL } from './lineItemLabel';

describe('lineItemLabel', () => {
    it('given a resolved catalog item, when labelled, then name and sku come from the catalog', () => {
        expect(lineItemLabel({ item_id: 'i1', description: 'x', items: { name: 'Stapler', sku: 'STP-1' } }))
            .toEqual({ name: 'Stapler', sku: 'STP-1', unresolved: false });
    });
    it('given no catalog item but a line description, when labelled, then the description is used', () => {
        expect(lineItemLabel({ item_id: null, description: 'Installation', items: null }))
            .toEqual({ name: 'Installation', sku: undefined, unresolved: false });
    });
    it('given a blank catalog name, when labelled, then the description wins over blank', () => {
        expect(lineItemLabel({ description: 'Desk', items: { name: '  ', sku: '' } }).name).toBe('Desk');
    });
    it('given neither name nor description, when labelled, then the explicit fallback and short id are returned', () => {
        const l = lineItemLabel({ item_id: '1234567890abcdef', description: '', items: null });
        expect(l.name).toBe(UNRESOLVED_ITEM_LABEL);
        expect(l.unresolved).toBe(true);
        expect(l.ref).toBe('12345678');
    });
    it('given no item_id at all, when labelled, then fallback has no ref', () => {
        expect(lineItemLabel({}).ref).toBeUndefined();
    });
});
