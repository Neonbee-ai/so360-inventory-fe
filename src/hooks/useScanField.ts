import { useCallback, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';

const DEBOUNCE_MS = 2000;

/**
 * Keyboard-wedge scanning for a Comb TextField: hardware scanners type the code and press Enter.
 * Submits the trimmed value once per Enter and ignores the same code arriving again within 2 seconds.
 */
export function useScanField(onScan: (code: string) => void) {
    const [value, setValue] = useState('');
    const last = useRef<{ code: string; at: number } | null>(null);

    const submit = useCallback((raw: string) => {
        const code = raw.trim();
        if (!code) return;
        const now = Date.now();
        if (last.current && last.current.code === code && now - last.current.at < DEBOUNCE_MS) {
            setValue('');
            return;
        }
        last.current = { code, at: now };
        setValue('');
        onScan(code);
    }, [onScan]);

    return {
        value,
        onChange: (e: ChangeEvent<HTMLInputElement>) => setValue(e.target.value),
        onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            submit(value);
        },
    };
}
