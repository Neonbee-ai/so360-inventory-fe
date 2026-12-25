import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import StockTrackingTab, { DELIVERY_INSTRUCTION_FLAG } from './StockTrackingTab';

const enabled = new Set<string>();
vi.mock('@so360/shell-context', () => ({
    useShellBridge: () => ({ isFeatureEnabled: (key: string) => enabled.has(key) }),
}));

const base = {
    min_stock_threshold: '', reorder_level: '', is_batch_tracked: false,
    is_serial_tracked: false, is_active: true, is_online_visible: true, delivery_instruction: '',
};
const field = () => document.querySelector<HTMLInputElement>('[name="delivery_instruction"]');

beforeEach(() => {
    enabled.clear();
    enabled.add(DELIVERY_INSTRUCTION_FLAG);
});

describe('StockTrackingTab delivery instruction (Pulse f627085a)', () => {
    it('Given the flag is on and the item is sold online / When rendered / Then the field is offered', () => {
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect(field()).not.toBeNull();
    });

    it('Given the flag is off / When rendered / Then the field is hidden', () => {
        enabled.clear();
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect(field()).toBeNull();
    });

    it('Given the item is not sold online / When rendered / Then the field is hidden', () => {
        render(<StockTrackingTab {...base} is_online_visible={false} updateField={vi.fn()} />);
        expect(field()).toBeNull();
    });

    it('Given a page that does not handle the value (item edit) / When rendered / Then the field is hidden', () => {
        render(<StockTrackingTab {...base} delivery_instruction={undefined} updateField={vi.fn()} />);
        expect(field()).toBeNull();
    });

    it('Given text is typed / When it changes / Then the form receives it', () => {
        const updateField = vi.fn();
        render(<StockTrackingTab {...base} updateField={updateField} />);
        fireEvent.change(field()!, { target: { value: 'Ships in 30 days' } });
        expect(updateField).toHaveBeenCalledWith('delivery_instruction', 'Ships in 30 days');
    });
});
