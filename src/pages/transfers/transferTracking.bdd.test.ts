/**
 * Serial / batch tracking rules for two-step transfers (FE) — BDD specs (Pulse 7985b8e1, W1.16).
 * The FE must refuse what the BE would refuse: SERIALS_REQUIRED, SERIAL_COUNT_MISMATCH,
 * BATCH_REQUIRED, BATCH_INSUFFICIENT, BATCH_QTY_MISMATCH; untracked lines pass untouched.
 */
import { describe, it, expect } from 'vitest';
import type { TransferLine, TransferLineTracking } from '../../services/stockTransferService';
import {
  emptyDraft, inTransitBatches, inTransitSerials, isTracked, receiveDraft, selectionFor, validateLineTracking,
} from './transferTracking';

const row = (over: Partial<TransferLineTracking> = {}): TransferLineTracking => ({
  serial_id: null, serial_number: null, batch_id: null, batch_number: null,
  quantity: 1, quantity_received: 0, quantity_returned: 0, ...over,
});
const line = (over: Partial<TransferLine> = {}): TransferLine => ({
  id: 'l1', item_id: 'i1', item: { id: 'i1', name: 'Router', sku: 'RT' }, quantity: 3,
  quantity_shipped: 0, quantity_received: 0, quantity_returned: 0, quantity_in_transit: 0, ...over,
});
const serialLine = (q = 3) => line({ tracking_mode: 'serial', quantity: q });
const batchLine = (q = 10) => line({ tracking_mode: 'batch', quantity: q });
const B1 = { batch_id: 'b1', batch_number: 'LOT-1', available: 6 };
const B2 = { batch_id: 'b2', batch_number: 'LOT-2', available: 4 };

describe('isTracked', () => {
  it.each([['serial', true], ['batch', true], ['unit', false], [undefined, false]] as const)(
    'Given a %s line / When asked if it is tracked / Then the answer is %s', (mode, expected) => {
      expect(isTracked(line({ tracking_mode: mode as any }))).toBe(expected);
    });
});

describe('validateLineTracking: serial lines', () => {
  it('Given no serials picked / When validated / Then a message mentioning serial numbers and the item is returned', () => {
    const m = validateLineTracking(serialLine(), 3, emptyDraft(), []);
    expect(m).toMatch(/serial/i);
    expect(m).toContain('Router');
  });

  it('Given 2 serials for quantity 3 / When validated / Then it asks for exactly 3', () => {
    const m = validateLineTracking(serialLine(), 3, { serials: ['A', 'B'], batchQty: {} }, []);
    expect(m).toMatch(/exactly 3/);
  });

  it('Given 4 serials for quantity 3 / When validated / Then it is refused (too many)', () => {
    expect(validateLineTracking(serialLine(), 3, { serials: ['A', 'B', 'C', 'D'], batchQty: {} }, [])).toMatch(/exactly 3/);
  });

  it('Given a fractional quantity / When validated / Then it is refused because serial items move in whole units', () => {
    expect(validateLineTracking(serialLine(2.5), 2.5, { serials: ['A', 'B'], batchQty: {} }, [])).not.toBeNull();
  });

  it('Given exactly as many serials as the quantity / When validated / Then it is accepted', () => {
    expect(validateLineTracking(serialLine(), 3, { serials: ['A', 'B', 'C'], batchQty: {} }, [])).toBeNull();
  });

  it('Given a quantity of 1 and 2 serials / When validated / Then the message is singular for one serial', () => {
    expect(validateLineTracking(serialLine(1), 1, { serials: ['A', 'B'], batchQty: {} }, [])).toMatch(/exactly 1 serial number\b(?!s)/);
  });
});

describe('validateLineTracking: batch lines', () => {
  it('Given no batch quantities entered / When validated / Then a message asking for a batch is returned', () => {
    expect(validateLineTracking(batchLine(), 10, emptyDraft(), [B1, B2])).toMatch(/batch/i);
  });

  it('Given only zero or blank batch quantities / When validated / Then it counts as nothing entered', () => {
    expect(validateLineTracking(batchLine(), 10, { serials: [], batchQty: { b1: '0', b2: '' } }, [B1, B2])).toMatch(/batch/i);
  });

  it('Given a batch quantity above what the batch has / When validated / Then it names the batch and its availability', () => {
    const m = validateLineTracking(batchLine(7), 7, { serials: [], batchQty: { b1: '7' } }, [B1, B2]);
    expect(m).toContain('LOT-1');
    expect(m).toContain('6');
  });

  it('Given a batch that is not on offer for this line / When validated / Then it is refused with 0 available', () => {
    expect(validateLineTracking(batchLine(2), 2, { serials: [], batchQty: { zz: '2' } }, [B1])).toMatch(/0 available/);
  });

  it('Given batch quantities that do not add up to the line quantity / When validated / Then it asks for the total', () => {
    const m = validateLineTracking(batchLine(10), 10, { serials: [], batchQty: { b1: '3', b2: '4' } }, [B1, B2]);
    expect(m).toMatch(/add up to 10/);
  });

  it('Given batch quantities that add up exactly within availability / When validated / Then it is accepted', () => {
    expect(validateLineTracking(batchLine(10), 10, { serials: [], batchQty: { b1: '6', b2: '4' } }, [B1, B2])).toBeNull();
  });

  it('Given decimal batch quantities that sum to the quantity / When validated / Then rounding noise does not block it', () => {
    const opts = [{ batch_id: 'b1', batch_number: 'L', available: 1 }, { batch_id: 'b2', batch_number: 'M', available: 1 }];
    expect(validateLineTracking(batchLine(0.3), 0.3, { serials: [], batchQty: { b1: '0.1', b2: '0.2' } }, opts)).toBeNull();
  });
});

describe('validateLineTracking: untracked lines', () => {
  it.each(['unit', undefined] as const)('Given a %s line with no selection / When validated / Then nothing is required', (mode) => {
    expect(validateLineTracking(line({ tracking_mode: mode as any }), 5, emptyDraft(), [])).toBeNull();
  });
});

describe('selectionFor', () => {
  it('Given a serial line / When the selection is built / Then only the serial numbers are sent', () => {
    expect(selectionFor(serialLine(), { serials: ['A', 'B'], batchQty: { b1: '5' } })).toEqual({ serial_numbers: ['A', 'B'] });
  });

  it('Given a batch line with quantities / When the selection is built / Then batches carry numeric quantities and zero rows are dropped', () => {
    expect(selectionFor(batchLine(), { serials: ['A'], batchQty: { b1: '6', b2: '0', b3: 'abc' } })).toEqual({ batches: [{ batch_id: 'b1', quantity: 6 }] });
  });

  it('Given an untracked line / When the selection is built / Then nothing extra is sent', () => {
    expect(selectionFor(line({ tracking_mode: 'unit' }), { serials: ['A'], batchQty: { b1: '1' } })).toEqual({});
  });
});

describe('in-transit options for the receive dialog', () => {
  const tracking = [
    row({ serial_id: 's1', serial_number: 'SN-1', quantity: 1, quantity_received: 1 }),
    row({ serial_id: 's2', serial_number: 'SN-2' }),
    row({ serial_id: 's3', serial_number: 'SN-3', quantity_returned: 1 }),
    row({ serial_id: 's4', serial_number: 'SN-4' }),
  ];

  it('Given serials that are received, returned or still open / When listed / Then only the ones still in transit remain', () => {
    expect(inTransitSerials(line({ tracking_mode: 'serial', tracking }))).toEqual(['SN-2', 'SN-4']);
  });

  it('Given batches partly received / When listed / Then each open batch shows the quantity left', () => {
    const l = line({
      tracking_mode: 'batch',
      tracking: [
        row({ batch_id: 'b1', batch_number: 'LOT-1', quantity: 6, quantity_received: 2 }),
        row({ batch_id: 'b2', batch_number: 'LOT-2', quantity: 4, quantity_received: 4 }),
        row({ batch_id: 'b3', batch_number: null, quantity: 5, quantity_returned: 1 }),
      ],
    });
    expect(inTransitBatches(l)).toEqual([
      { batch_id: 'b1', batch_number: 'LOT-1', available: 4 },
      { batch_id: 'b3', batch_number: null, available: 4 },
    ]);
  });

  it('Given a line without tracking rows / When listed / Then both lists are empty', () => {
    expect(inTransitSerials(line())).toEqual([]);
    expect(inTransitBatches(line())).toEqual([]);
  });

  it('Given an in-transit line / When the receive dialog is prefilled / Then every open serial and the full open batch quantity are preselected', () => {
    const l = line({
      tracking_mode: 'serial', tracking,
    });
    expect(receiveDraft(l).serials).toEqual(['SN-2', 'SN-4']);
    const b = line({ tracking_mode: 'batch', tracking: [row({ batch_id: 'b1', batch_number: 'L', quantity: 6, quantity_received: 2 })] });
    expect(receiveDraft(b).batchQty).toEqual({ b1: '4' });
  });

  it('Given the prefilled draft of a partly received serial line / When validated for the remaining quantity / Then it passes', () => {
    const l = line({ tracking_mode: 'serial', quantity: 4, tracking });
    expect(validateLineTracking(l, 2, receiveDraft(l), [])).toBeNull();
  });
});
