import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useScanField } from './useScanField';

const type = (r: any, text: string) => act(() => r.result.current.onChange({ target: { value: text } } as any));
const enter = (r: any) => act(() => r.result.current.onKeyDown({ key: 'Enter', preventDefault: vi.fn() } as any));

describe('useScanField keyboard-wedge scanning (W3.3, Pulse 524be24b)', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-10T10:00:00Z')); });
    afterEach(() => vi.useRealTimers());

    it('Given a typed code, When Enter is pressed, Then onScan gets the trimmed code and the field clears', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        type(r, '  00123456  ');
        enter(r);
        expect(onScan).toHaveBeenCalledWith('00123456');
        expect(r.result.current.value).toBe('');
    });
    it('Given an empty or blank field, When Enter is pressed, Then nothing is scanned', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        enter(r);
        type(r, '   ');
        enter(r);
        expect(onScan).not.toHaveBeenCalled();
    });
    it('Given a key other than Enter, When pressed, Then nothing is scanned', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        type(r, 'ABC');
        act(() => r.result.current.onKeyDown({ key: 'a', preventDefault: vi.fn() } as any));
        expect(onScan).not.toHaveBeenCalled();
    });
    it('Given the same code scanned twice within 2 seconds, Then it is submitted once', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        type(r, 'PAL-1'); enter(r);
        act(() => { vi.advanceTimersByTime(1000); });
        type(r, 'PAL-1'); enter(r);
        expect(onScan).toHaveBeenCalledTimes(1);
    });
    it('Given the same code scanned again after 2 seconds, Then it is submitted again', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        type(r, 'PAL-1'); enter(r);
        act(() => { vi.advanceTimersByTime(2500); });
        type(r, 'PAL-1'); enter(r);
        expect(onScan).toHaveBeenCalledTimes(2);
    });
    it('Given two different codes in quick succession, Then both are submitted', () => {
        const onScan = vi.fn();
        const r = renderHook(() => useScanField(onScan));
        type(r, 'PAL-1'); enter(r);
        type(r, 'BIN-9'); enter(r);
        expect(onScan.mock.calls.map((c) => c[0])).toEqual(['PAL-1', 'BIN-9']);
    });
});
