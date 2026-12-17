import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import StockTrackingTab from './StockTrackingTab';

const flagOn = { value: true };
vi.mock('@so360/shell-context', () => ({
    useShellBridge: () => ({ isFeatureEnabled: () => flagOn.value }),
}));

const base = {
    min_stock_threshold: '', reorder_level: '', is_batch_tracked: false,
    is_serial_tracked: false, is_active: true,
};

describe('StockTrackingTab ecommerce toggles', () => {
    it('given the flag is off, when rendered, then the toggles are hidden', () => {
        flagOn.value = false;
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect(screen.queryByLabelText(/Show Stock/i)).toBeNull();
        flagOn.value = true;
    });

    it('given no ecommerce settings, when rendered, then both toggles default to on', () => {
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect((screen.getByLabelText(/Available on Ecommerce/i) as HTMLInputElement).checked).toBe(true);
        expect((screen.getByLabelText(/Show Stock/i) as HTMLInputElement).checked).toBe(true);
    });

    it('given Show Stock on, when unchecked, then updateField gets show_stock=false', () => {
        const updateField = vi.fn();
        render(<StockTrackingTab {...base} updateField={updateField} />);
        fireEvent.click(screen.getByLabelText(/Show Stock/i));
        expect(updateField).toHaveBeenCalledWith('show_stock', false);
    });

    it('given available on, when unchecked, then updateField gets available_on_ecommerce=false', () => {
        const updateField = vi.fn();
        render(<StockTrackingTab {...base} updateField={updateField} />);
        fireEvent.click(screen.getByLabelText(/Available on Ecommerce/i));
        expect(updateField).toHaveBeenCalledWith('available_on_ecommerce', false);
    });
});

describe('StockTrackingTab project task mode (Pulse b1512967)', () => {
    it('given the deal-line-tasks flag is off, when rendered, then the task mode field is hidden', () => {
        flagOn.value = false;
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect(screen.queryByText(/One task per unit/i)).toBeNull();
        flagOn.value = true;
    });

    it('given the flag is on and no task_mode, when rendered, then One task per line is selected', () => {
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect((screen.getByLabelText(/One task per line/i) as HTMLInputElement).checked).toBe(true);
        expect((screen.getByLabelText(/One task per unit/i) as HTMLInputElement).checked).toBe(false);
    });

    it('given per_unit is saved, when rendered, then One task per unit is selected', () => {
        render(<StockTrackingTab {...base} task_mode="per_unit" updateField={vi.fn()} />);
        expect((screen.getByLabelText(/One task per unit/i) as HTMLInputElement).checked).toBe(true);
    });

    it('given per_line, when One task per unit is chosen, then updateField gets task_mode=per_unit', () => {
        const updateField = vi.fn();
        render(<StockTrackingTab {...base} updateField={updateField} />);
        fireEvent.click(screen.getByLabelText(/One task per unit/i));
        expect(updateField).toHaveBeenCalledWith('task_mode', 'per_unit');
    });
});

describe('StockTrackingTab Sell online + channels (Pulse 3ae515c5)', () => {
    it('given the tab, when rendered, then the switch reads Sell online with the new description', () => {
        render(<StockTrackingTab {...base} updateField={vi.fn()} />);
        expect(screen.getByLabelText(/Sell online/i)).toBeTruthy();
        expect(screen.queryByText('Online Visible')).toBeNull();
        expect(screen.getByText(/Show this item in your online store and other online channels\. Needs Active\./i)).toBeTruthy();
    });

    it('given Sell online is on and the flag is on, when rendered, then every channel except pos is selected', () => {
        render(<StockTrackingTab {...base} is_online_visible updateField={vi.fn()} />);
        const group = screen.getByRole('group', { name: /Sell on channels/i });
        const boxes = Array.from(group.querySelectorAll('input[type=checkbox]')) as HTMLInputElement[];
        expect(boxes.map(b => b.value)).toEqual(['web', 'mobile', 'whatsapp', 'facebook', 'instagram', 'neura']);
        expect(boxes.every(b => b.checked)).toBe(true);
    });

    it('given hidden_on_channels has whatsapp, when rendered, then whatsapp is unselected', () => {
        render(<StockTrackingTab {...base} is_online_visible hidden_on_channels={['whatsapp']} updateField={vi.fn()} />);
        const group = screen.getByRole('group', { name: /Sell on channels/i });
        const wa = group.querySelector('input[value=whatsapp]') as HTMLInputElement;
        expect(wa.checked).toBe(false);
    });

    it('given all selected, when web is unchecked, then updateField gets hidden_on_channels=[web]', () => {
        const updateField = vi.fn();
        render(<StockTrackingTab {...base} is_online_visible updateField={updateField} />);
        const group = screen.getByRole('group', { name: /Sell on channels/i });
        fireEvent.click(group.querySelector('input[value=web]') as HTMLInputElement);
        expect(updateField).toHaveBeenCalledWith('hidden_on_channels', ['web']);
    });

    it('given Sell online is off, when rendered, then the channel picker is hidden', () => {
        render(<StockTrackingTab {...base} is_online_visible={false} updateField={vi.fn()} />);
        expect(screen.queryByRole('group', { name: /Sell on channels/i })).toBeNull();
    });

    it('given the flag is off, when rendered, then the channel picker is hidden', () => {
        flagOn.value = false;
        render(<StockTrackingTab {...base} is_online_visible updateField={vi.fn()} />);
        expect(screen.queryByRole('group', { name: /Sell on channels/i })).toBeNull();
        flagOn.value = true;
    });
});
