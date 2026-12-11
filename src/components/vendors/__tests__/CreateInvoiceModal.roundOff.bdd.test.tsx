import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

/** BDD: signed round off on the vendor invoice, applied after GST (Pulse ff4a616f). */

const mockCreate = vi.hoisted(() => vi.fn());
vi.mock('../../../services/procurementService', () => ({
    procurementService: { createVendorInvoice: (...a: any[]) => mockCreate(...a) },
}));
vi.mock('../../../services/mediaService', () => ({ mediaService: { uploadDocument: vi.fn() } }));
vi.mock('../../../services/inventoryService', () => ({ inventoryService: { getOrgId: () => 'org-1' } }));

const mockFlag = vi.hoisted(() => vi.fn((_k: string) => true));
vi.mock('@so360/shell-context', () => ({
    useShellBridge: () => ({ isFeatureEnabled: mockFlag }),
    useBusinessSettings: () => ({ settings: { base_currency: 'INR', document_language: 'en-IN' } }),
}));
vi.mock('../../../utils/formatters', () => ({
    useInventoryFormatters: () => ({
        businessToday: () => '2026-12-10',
        formatCurrency: (n: number) =>
            `₹${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    }),
}));

import { CreateInvoiceModal, BILL_ROUND_OFF_FLAG, roundOffError } from '../CreateInvoiceModal';

const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const submit = () => fireEvent.submit(document.getElementById('create-vendor-invoice-form') as HTMLFormElement);

const open = () =>
    render(
        <CreateInvoiceModal isOpen onClose={vi.fn()} vendorId="v1" vendorPOs={[]} onSuccess={onSuccess} />,
    );
let onSuccess: ReturnType<typeof vi.fn>;

/** Taxable 1000 with CGST 9% + SGST 9% = 180 tax, 1180 before round off. */
const fillIntraState = (taxable = '1000') => {
    type('invoice_number', 'INV-77');
    type('taxable_amount', taxable);
    type('gst_type', 'intra');
    type('cgst_rate', '9');
};

beforeEach(() => {
    vi.clearAllMocks();
    onSuccess = vi.fn();
    mockFlag.mockImplementation((k: string) => k === BILL_ROUND_OFF_FLAG);
    mockCreate.mockResolvedValue({ id: 'vi1' });
});

describe('Given the round-off flag is off', () => {
    it('When the modal opens / Then Round Off and Final Payable Amount are hidden', () => {
        mockFlag.mockReturnValue(false);
        open();
        expect(field('round_off')).toBeNull();
        expect(field('final_payable_amount')).toBeNull();
    });

    it('When an invoice is submitted / Then the total is taxable plus GST and no round_off is sent', async () => {
        mockFlag.mockReturnValue(false);
        open();
        fillIntraState();
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        const payload = mockCreate.mock.calls[0][0];
        expect(payload.total_amount).toBe(1180);
        expect(payload).not.toHaveProperty('round_off');
    });
});

describe('Given the round-off flag is on', () => {
    it('When the modal opens / Then the flag is asked by its key and both fields show', () => {
        open();
        expect(mockFlag).toHaveBeenCalledWith(BILL_ROUND_OFF_FLAG);
        expect(field('round_off')).not.toBeNull();
        expect(field('final_payable_amount')).not.toBeNull();
    });

    it('When -0.40 is entered on taxable 1000 with CGST 9% and SGST 9% / Then the final payable shows 1,179.60', () => {
        open();
        fillIntraState();
        type('round_off', '-0.40');
        expect(field('final_payable_amount').value).toContain('1,179.60');
    });

    it('When -0.40 is entered and the invoice is submitted / Then total_amount is 1179.6, round_off is -0.4 and taxable and GST are unchanged', async () => {
        open();
        fillIntraState();
        type('round_off', '-0.40');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        expect(mockCreate.mock.calls[0][0]).toMatchObject({
            total_amount: 1179.6,
            round_off: -0.4,
            taxable_amount: 1000,
            cgst_amount: 90,
            sgst_amount: 90,
        });
        expect(onSuccess).toHaveBeenCalledWith({ id: 'vi1' });
    });

    it('When +0.40 is entered / Then the final payable is 1,180.40 and total_amount 1180.4 is submitted', async () => {
        open();
        fillIntraState();
        type('round_off', '0.40');
        expect(field('final_payable_amount').value).toContain('1,180.40');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        expect(mockCreate.mock.calls[0][0]).toMatchObject({ total_amount: 1180.4, round_off: 0.4 });
    });

    it('When round off is entered then cleared back to 0 / Then no round_off is sent and the total is 1180', async () => {
        open();
        fillIntraState();
        type('round_off', '-0.40');
        type('round_off', '0');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        const payload = mockCreate.mock.calls[0][0];
        expect(payload.total_amount).toBe(1180);
        expect(payload).not.toHaveProperty('round_off');
    });

    it('When taxable changes after round off was entered / Then the base is recalculated and the round off is applied once', async () => {
        open();
        fillIntraState();
        type('round_off', '-0.40');
        type('taxable_amount', '2000');
        expect(field('final_payable_amount').value).toContain('2,359.60');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        expect(mockCreate.mock.calls[0][0]).toMatchObject({
            taxable_amount: 2000,
            cgst_amount: 180,
            sgst_amount: 180,
            total_amount: 2359.6,
            round_off: -0.4,
        });
    });
});

describe('Given an invalid round off', () => {
    it('When the text is not a number / Then the currency field keeps no value and no round_off is sent', async () => {
        open();
        fillIntraState();
        type('round_off', 'abc');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('round_off');
        expect(mockCreate.mock.calls[0][0]).toMatchObject({ total_amount: 1180 });
    });

    it('When it has 3 decimals / Then an error shows and the invoice is not created', () => {
        open();
        fillIntraState();
        type('round_off', '-0.405');
        submit();
        expect(screen.getAllByText(/at most 2 decimals/i).length).toBeGreaterThan(0);
        expect(mockCreate).not.toHaveBeenCalled();
    });

    it('When it would make the final payable negative / Then an error shows and the invoice is not created', () => {
        open();
        fillIntraState();
        type('round_off', '-1200');
        submit();
        expect(screen.getAllByText(/cannot be negative/i).length).toBeGreaterThan(0);
        expect(mockCreate).not.toHaveBeenCalled();
    });
});

describe('Given a round off above 1% of the total (Pulse aaf2b5d2)', () => {
    it('When +500 is entered on 1180 / Then the final payable is 1,680.00 and total_amount 1680 is submitted', async () => {
        open();
        fillIntraState();
        type('round_off', '500');
        expect(field('final_payable_amount').value).toContain('1,680.00');
        submit();
        await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
        expect(mockCreate.mock.calls[0][0]).toMatchObject({ total_amount: 1680, round_off: 500, taxable_amount: 1000 });
    });
});

describe('Given a submit already in flight', () => {
    it('When the form is submitted twice while saving / Then the invoice is created once', async () => {
        let release: (v: unknown) => void = () => undefined;
        mockCreate.mockReturnValue(new Promise((r) => { release = r; }));
        open();
        fillIntraState();
        type('round_off', '-0.40');
        submit();
        submit();
        expect(mockCreate).toHaveBeenCalledTimes(1);
        release({ id: 'vi1' });
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    });
});

describe('Given roundOffError', () => {
    it('When the currency field is empty (null) / Then there is no error', () => {
        expect(roundOffError(null, 1180)).toBeNull();
    });

    it('When -0.4 on 1180 / Then it is accepted', () => {
        expect(roundOffError(-0.4, 1180)).toBeNull();
    });

    it('When 500 on 13600 (above the old 1% cap, Pulse aaf2b5d2) / Then it is accepted in both directions', () => {
        expect(roundOffError(500, 13600)).toBeNull();
        expect(roundOffError(-500, 13600)).toBeNull();
    });

    it('When the round off would make the final payable negative / Then it is rejected', () => {
        expect(roundOffError(-1, 0.5)).toMatch(/negative/i);
    });

    it('When the value has 3 decimals or is not numeric / Then it is rejected', () => {
        expect(roundOffError(0.123, 1180)).not.toBeNull();
        expect(roundOffError(Number.NaN, 1180)).not.toBeNull();
        expect(roundOffError(Number.POSITIVE_INFINITY, 1180)).not.toBeNull();
    });
});
