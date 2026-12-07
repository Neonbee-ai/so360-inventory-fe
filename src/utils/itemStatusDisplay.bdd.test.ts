import { describe, it, expect } from 'vitest';
import { getItemStatusDisplay } from './itemStatusDisplay';

describe('getItemStatusDisplay', () => {
    it('given lifecycle draft and is_active true, when displayed, then shows Draft not Active', () => {
        const s = getItemStatusDisplay({ product_status: 'draft', is_active: true });
        expect(s.label).toBe('Draft');
        expect(s.isActive).toBe(false);
    });
    it('given no product_status, when displayed, then defaults to Draft', () => {
        expect(getItemStatusDisplay({ is_active: true }).label).toBe('Draft');
    });
    it('given lifecycle active and is_active true, when displayed, then shows Active', () => {
        expect(getItemStatusDisplay({ product_status: 'active', is_active: true })).toEqual({ label: 'Active', tone: 'success', isActive: true });
    });
    it('given lifecycle active and is_active false, when displayed, then shows Inactive', () => {
        expect(getItemStatusDisplay({ product_status: 'active', is_active: false }).label).toBe('Inactive');
    });
    it('given lifecycle archived, when displayed, then shows Archived even if is_active true', () => {
        const s = getItemStatusDisplay({ product_status: 'archived', is_active: true });
        expect(s.label).toBe('Archived');
        expect(s.isActive).toBe(false);
    });
});
