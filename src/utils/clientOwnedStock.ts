import type { ShellContextType } from '@so360/shell-context';

/**
 * Client-owned stock (3PL) helpers. Pure, no I/O.
 * Backend contract: `owner` query param (`own` | partner uuid) and `owner_customer_id`
 * on stock reads and writes, behind submodule:inventory:client_owned_stock.
 */

export const CLIENT_OWNED_STOCK_FLAG = 'submodule:inventory:client_owned_stock';

/** `owner=own` selects the tenant's own stock; any other value is a Core partner id. */
export const OWNER_OWN = 'own';

/** Only an explicit `true` turns the feature on (a missing bridge fn means off). */
export function isClientOwnedStockEnabled(shell: ShellContextType | null): boolean {
    try {
        return shell?.isFeatureEnabled?.(CLIENT_OWNED_STOCK_FLAG) === true;
    } catch {
        return false;
    }
}

/** Owner value of a stock row: null/absent is the tenant's own stock. */
export function ownerOf(row: { owner_customer_id?: string | null }): string {
    return row.owner_customer_id || OWNER_OWN;
}

/** Display name of an owner value, falling back to a neutral label until the partner name loads. */
export function ownerLabel(owner: string, names: Record<string, string>, ownLabel = 'Own stock'): string {
    if (owner === OWNER_OWN) return ownLabel;
    return names[owner] ?? 'Client';
}

/** Body field for write calls: omit for own stock so the BE keeps tenant stock the default. */
export function ownerBody(owner: string): { owner_customer_id?: string } {
    return owner && owner !== OWNER_OWN ? { owner_customer_id: owner } : {};
}
