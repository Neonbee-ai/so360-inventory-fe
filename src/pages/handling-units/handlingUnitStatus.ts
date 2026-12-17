import type { BadgeTone } from '@so360/design-system';
import type { HuStatus, HuType } from '../../services/handlingUnitService';

export const HU_STATUS: Record<HuStatus, { label: string; tone: BadgeTone }> = {
    open: { label: 'Open', tone: 'info' },
    closed: { label: 'Closed', tone: 'neutral' },
    in_stock: { label: 'In stock', tone: 'success' },
    picked: { label: 'Picked', tone: 'warning' },
    shipped: { label: 'Shipped', tone: 'neutral' },
    void: { label: 'Void', tone: 'neutral' },
};

export const HU_TYPE_LABEL: Record<HuType, string> = {
    pallet: 'Pallet',
    carton: 'Carton',
    tote: 'Tote',
    other: 'Other',
};

export const HU_TYPE_OPTIONS = (Object.keys(HU_TYPE_LABEL) as HuType[]).map((value) => ({ value, label: HU_TYPE_LABEL[value] }));

export const HU_TABS: Array<{ id: HuStatus; label: string }> = [
    { id: 'open', label: 'Open' },
    { id: 'closed', label: 'Closed' },
    { id: 'in_stock', label: 'In stock' },
    { id: 'picked', label: 'Picked' },
];
