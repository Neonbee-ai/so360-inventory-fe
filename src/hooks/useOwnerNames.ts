import { useEffect, useState } from 'react';
import { inventoryService } from '../services/inventoryService';
import { OWNER_OWN } from '../utils/clientOwnedStock';

/** Resolves Core partner names for the owner ids shown in a table; ids it cannot read stay unresolved. */
export function useOwnerNames(ownerIds: Array<string | null | undefined>, enabled: boolean): Record<string, string> {
    const [names, setNames] = useState<Record<string, string>>({});
    const key = Array.from(new Set(ownerIds.filter((id): id is string => !!id && id !== OWNER_OWN))).sort().join(',');

    useEffect(() => {
        if (!enabled || !key) return;
        let alive = true;
        const missing = key.split(',').filter((id) => !(id in names));
        if (missing.length === 0) return;
        Promise.all(missing.map((id) => inventoryService.getOwnerPartner(id).catch(() => null))).then((rows) => {
            if (!alive) return;
            setNames((prev) => {
                const next = { ...prev };
                rows.forEach((p, i) => { if (p) next[missing[i]] = p.name; });
                return next;
            });
        });
        return () => { alive = false; };
    }, [key, enabled]);

    return names;
}
