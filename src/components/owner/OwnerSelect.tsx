import React, { useEffect, useState } from 'react';
import { Combobox, type ComboboxOption } from '@so360/design-system';
import { inventoryService } from '../../services/inventoryService';
import { OWNER_OWN } from '../../utils/clientOwnedStock';

interface OwnerSelectProps {
    name: string;
    /** `own` or a Core partner id; empty = nothing chosen. */
    value: string;
    onChange: (owner: string) => void;
    label?: string;
    hint?: string;
    disabled?: boolean;
    /** Offer "Own stock" as a choice (filters, receipts). Off where only a client is valid. */
    includeOwn?: boolean;
    ownLabel?: string;
    clearable?: boolean;
}

/** Owner picker over the Core partner master (customer partners) — one source of client data. */
export const OwnerSelect = ({
    name, value, onChange, label, hint, disabled, includeOwn = true, ownLabel = 'Own stock', clearable = true,
}: OwnerSelectProps) => {
    const [selected, setSelected] = useState<ComboboxOption | null>(null);
    const ownOption: ComboboxOption = { value: OWNER_OWN, label: ownLabel };

    useEffect(() => {
        if (!value) { setSelected(null); return; }
        if (value === OWNER_OWN) { setSelected({ value: OWNER_OWN, label: ownLabel }); return; }
        if (selected?.value === value) return;
        let alive = true;
        inventoryService.getOwnerPartner(value)
            .then((p) => { if (alive) setSelected({ value, label: p?.name ?? 'Client' }); })
            .catch(() => { if (alive) setSelected({ value, label: 'Client' }); });
        return () => { alive = false; };
    }, [value, ownLabel]);

    const loadOptions = async (query: string): Promise<ComboboxOption[]> => {
        const partners = await inventoryService.searchOwnerPartners(query);
        const rows = partners.map((p) => ({ value: p.id, label: p.name, description: p.email ?? undefined }));
        const showOwn = includeOwn && ownLabel.toLowerCase().includes(query.trim().toLowerCase());
        return showOwn ? [ownOption, ...rows] : rows;
    };

    return (
        <Combobox
            name={name}
            label={label}
            hint={hint}
            disabled={disabled}
            clearable={clearable}
            placeholder="Search clients"
            options={selected ? [selected] : includeOwn ? [ownOption] : []}
            value={value || null}
            loadOptions={loadOptions}
            onChange={(v, opt) => { setSelected(opt); onChange(v ?? ''); }}
        />
    );
};
