import { describe, it, expect } from 'vitest';
import { accountingLabel, accountingNotice, accountingStateOf, userFacingSyncError, canRetrySync } from './vendorInvoiceAccounting';

/** BDD: how the Accounting bill hand-off reads on the Vendor profile (Pulse a4e95994). */
const synced = { sync_status: 'synced' as const, bill_id: 'b1', bill_number: 'INV-9', bill_status: 'pending' };

describe('Given a vendor invoice', () => {
    it('When its state is on metadata or on a create response / Then it is found either way', () => {
        expect(accountingStateOf({ metadata: { accounting: synced } })).toBe(synced);
        expect(accountingStateOf({ accounting: synced })).toBe(synced);
        expect(accountingStateOf(null)).toBeNull();
    });
    it('When it has no state / Then the table says it is not in Accounting', () => {
        expect(accountingLabel(null)).toBe('Not in Accounting');
    });
    it('When pending, posted, draft or failed / Then each has its own label', () => {
        expect(accountingLabel(synced)).toBe('Bill pending approval');
        expect(accountingLabel({ ...synced, bill_status: 'approved' })).toBe('Bill posted');
        expect(accountingLabel({ ...synced, sync_status: 'needs_accounting_details' })).toBe('Bill draft — needs details');
        expect(accountingLabel({ ...synced, sync_status: 'failed' })).toBe('Sync failed');
    });
    it('When a sync is in progress / Then the label says Syncing and the notice asks to check again', () => {
        expect(accountingLabel({ ...synced, sync_status: 'in_progress' })).toBe('Syncing…');
        expect(accountingNotice({ ...synced, sync_status: 'in_progress' })).toMatchObject({ variant: 'warning', message: expect.stringMatching(/still creating the bill/) });
    });
    it('When the bill was created / Then the notice names it and says the journal posts on approval', () => {
        expect(accountingNotice(synced)).toEqual({
            variant: 'success',
            message: 'Bill INV-9 is in Accounting → Bills, pending approval. Its journal entry posts when the bill is approved.',
        });
    });
    it('When the bill needs details / Then the notice lists them in plain words', () => {
        expect(accountingNotice({ ...synced, bill_number: null, sync_status: 'needs_accounting_details', needs_accounting_details: ['tax_code', 'expense_account', 'x'] })).toEqual({
            variant: 'warning',
            message: 'The bill was saved as a draft in Accounting → Bills. Before approval an accountant needs to add: GST / tax code, expense account, x.',
        });
    });
    it('When the hand-off failed or returned nothing / Then an error notice, with the reason when known', () => {
        expect(accountingNotice({ ...synced, sync_status: 'failed', error: 'down' }).message).toContain('could not create its bill: down.');
        expect(accountingNotice(null).variant).toBe('error');
    });
});

describe('Given a failed sync caused by credentials or connectivity (Pulse aaf2b5d2)', () => {
    it('When the error is "Invalid internal service key" / Then the notice hides it and says to retry or contact an admin', () => {
        const m = accountingNotice({ ...synced, sync_status: 'failed', error: 'Invalid internal service key' }).message;
        expect(m).not.toMatch(/service key/i);
        expect(m).toContain('could not create its bill. Retry from the invoice, or contact your administrator');
    });
    it.each(['Unauthorized', 'Accounting answered HTTP 401', 'Accounting answered HTTP 503', 'fetch failed', 'Accounting could not be reached'])(
        'When the error is %p / Then it is treated as technical',
        (e) => expect(userFacingSyncError(e)).toBeNull(),
    );
    it('When the error is a business reason / Then it is shown as is', () => {
        expect(userFacingSyncError('Vendor is not mapped to a payable account')).toBe('Vendor is not mapped to a payable account');
        expect(userFacingSyncError(undefined)).toBeNull();
        expect(userFacingSyncError('Bill 512 already exists for this vendor')).toBe('Bill 512 already exists for this vendor');
    });
});

describe('Given canRetrySync (Pulse aaf2b5d2)', () => {
    const now = Date.parse('2026-12-11T10:00:00Z');
    const st = (sync_status: any, last_attempt_at?: string) => ({ sync_status, bill_id: null, last_attempt_at } as any);
    it('When failed / Then retry is allowed', () => expect(canRetrySync(st('failed'), now)).toBe(true));
    it('When synced or no state / Then retry is not offered', () => {
        expect(canRetrySync(st('synced'), now)).toBe(false);
        expect(canRetrySync(null, now)).toBe(false);
    });
    it('When in progress for 30s / Then retry is not offered', () => expect(canRetrySync(st('in_progress', '2026-12-11T09:59:30Z'), now)).toBe(false));
    it('When in progress for over 60s or with no timestamp / Then retry is allowed', () => {
        expect(canRetrySync(st('in_progress', '2026-12-11T09:58:00Z'), now)).toBe(true);
        expect(canRetrySync(st('in_progress'), now)).toBe(true);
    });
});
