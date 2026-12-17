/**
 * How a vendor invoice's Accounting bill hand-off reads on the Vendor profile
 * (Pulse a4e95994). The state comes from inventory-be
 * `vendor_invoices.metadata.accounting`.
 */
export interface AccountingSyncState {
    sync_status: 'synced' | 'needs_accounting_details' | 'failed' | 'in_progress';
    bill_id: string | null;
    bill_number: string | null;
    bill_status: string | null;
    needs_accounting_details?: string[];
    error?: string | null;
    synced_at?: string | null;
    last_attempt_at?: string | null;
}

const DETAIL_LABELS: Record<string, string> = {
    tax_code: 'GST / tax code',
    expense_account: 'expense account',
};

export const accountingStateOf = (invoice: any): AccountingSyncState | null =>
    invoice?.metadata?.accounting ?? invoice?.accounting ?? null;

/** Server treats an in_progress claim older than this as abandoned (inventory-be isSyncInProgress). */
export const SYNC_IN_PROGRESS_STALE_MS = 60_000;

/** True when the invoice can be retried: failed, or stuck in_progress past the stale window. */
export function canRetrySync(state: AccountingSyncState | null, nowMs: number = Date.now()): boolean {
    if (!state) return false;
    if (state.sync_status === 'failed') return true;
    if (state.sync_status !== 'in_progress') return false;
    const at = Date.parse(String(state.last_attempt_at ?? ''));
    return !Number.isFinite(at) || nowMs - at > SYNC_IN_PROGRESS_STALE_MS;
}

/** Short status for the invoices table. */
export function accountingLabel(state: AccountingSyncState | null): string {
    if (!state) return 'Not in Accounting';
    if (state.sync_status === 'in_progress') return 'Syncing…';
    if (state.sync_status === 'failed') return 'Sync failed';
    if (state.sync_status === 'needs_accounting_details') return 'Bill draft — needs details';
    if (state.bill_status === 'approved' || state.bill_status === 'paid' || state.bill_status === 'partially_paid') return 'Bill posted';
    return 'Bill pending approval';
}

/**
 * Errors that are about service credentials or connectivity, not about the
 * invoice. They mean nothing to the user and must not leak auth details
 * (Pulse aaf2b5d2); the server log keeps the technical cause.
 */
const TECHNICAL_ERROR = /internal service key|internal key|unauthori[sz]ed|forbidden|HTTP (?:401|403|5\d\d)\b|invalid token|jwt|could not be reached|fetch failed|ECONN|ETIMEDOUT|timed? ?out/i;

/** The reason shown to the user for a failed sync, or null when it is technical. */
export function userFacingSyncError(error?: string | null): string | null {
    if (!error) return null;
    return TECHNICAL_ERROR.test(error) ? null : error;
}

/** The sentence shown right after an invoice is created. */
export function accountingNotice(state: AccountingSyncState | null): { variant: 'success' | 'warning' | 'error'; message: string } {
    if (!state || state.sync_status === 'failed') {
        return {
            variant: 'error',
            message: (() => {
                const reason = userFacingSyncError(state?.error);
                return reason
                    ? `The invoice was saved, but Accounting could not create its bill: ${reason}. Retry from the invoice before paying it.`
                    : 'The invoice was saved, but Accounting could not create its bill. Retry from the invoice, or contact your administrator if it keeps failing.';
            })(),
        };
    }
    if (state.sync_status === 'in_progress') {
        return { variant: 'warning', message: 'Accounting is still creating the bill. Check again in a minute.' };
    }
    const ref = state.bill_number ? `Bill ${state.bill_number}` : 'The bill';
    if (state.sync_status === 'needs_accounting_details') {
        const missing = (state.needs_accounting_details ?? []).map((m) => DETAIL_LABELS[m] ?? m);
        return {
            variant: 'warning',
            message: `${ref} was saved as a draft in Accounting → Bills. Before approval an accountant needs to add: ${missing.join(', ')}.`,
        };
    }
    return {
        variant: 'success',
        message: `${ref} is in Accounting → Bills, pending approval. Its journal entry posts when the bill is approved.`,
    };
}
