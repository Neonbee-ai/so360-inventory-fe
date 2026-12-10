import type { BadgeTone } from '@so360/design-system';
import type { AsnStatus } from '../../services/clientAsnService';

export const ASN_STATUS: Record<AsnStatus, { label: string; tone: BadgeTone }> = {
    draft: { label: 'Draft', tone: 'neutral' },
    submitted: { label: 'Submitted', tone: 'info' },
    receiving: { label: 'Receiving', tone: 'warning' },
    received: { label: 'Received', tone: 'success' },
    closed: { label: 'Closed', tone: 'neutral' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const ASN_TABS: Array<{ id: AsnStatus; label: string }> = [
    { id: 'draft', label: 'Draft' },
    { id: 'submitted', label: 'Submitted' },
    { id: 'receiving', label: 'Receiving' },
    { id: 'received', label: 'Received' },
    { id: 'closed', label: 'Closed' },
];

export const VARIANCE_LABEL: Record<string, string> = {
    over: 'Over',
    short: 'Short',
    damaged: 'Damaged',
    unexpected: 'Unexpected',
};

export const toNumber = (v: number | string | null | undefined): number => Number(v ?? 0);
