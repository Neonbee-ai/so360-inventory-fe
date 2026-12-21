import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockGetPRDetail = vi.fn();
const mockApprovePR = vi.fn();
const mockGetConversionPayload = vi.fn();
const mockClosePR = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/procurementService', () => ({
  procurementService: {
    getPRDetail: (...a: any[]) => mockGetPRDetail(...a),
    getCoverage: () => Promise.resolve({ rows: [] }),
    approvePR: (...a: any[]) => mockApprovePR(...a),
    getConversionPayload: (...a: any[]) => mockGetConversionPayload(...a),
    closePR: (...a: any[]) => mockClosePR(...a),
  },
}));
vi.mock('react-router-dom', () => ({ useParams: () => ({ id: 'abcdef12-0000-0000-0000-000000000000' }), useNavigate: () => mockNavigate }));
vi.mock('../../utils/formatters', () => ({
  useInventoryFormatters: () => ({
    formatDate: (d: string) => d ?? '', formatDateTime: (d: string) => d ?? '', formatCurrency: (v: number) => `$${v}`,
  }),
}));

import PRDetailPage, { shortSourceRef } from './PRDetailPage';

const makePR = (o: any = {}) => ({
  id: 'abcdef12-0000-0000-0000-000000000000', status: 'approved', description: 'Need stuff', required_date: '2025-03-01',
  created_at: '2025-01-01', requester: { full_name: 'Jane', email: 'j@x.com' },
  pr_lines: [{ id: 'l1', item_id: 'i1', description: 'Pens', quantity: 2, estimated_unit_price: 10 }],
  linked_pos: [], approval_gates: [], ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGetPRDetail.mockResolvedValue(makePR());
  mockGetConversionPayload.mockResolvedValue({ is_fully_converted: false });
});

describe('PRDetailPage (Comb)', () => {
  it('Given the API answers 404 / When loaded / Then it settles on "PR not found" inside the page shell', async () => {
    mockGetPRDetail.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));
    render(<PRDetailPage />);
    expect(await screen.findByText(/Record not found/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Purchase Requisition' })).toBeInTheDocument();
  });

  it('Given the API answers 400 for a malformed id / When loaded / Then it shows "PR not found"', async () => {
    mockGetPRDetail.mockRejectedValue(Object.assign(new Error('Validation failed'), { status: 400 }));
    render(<PRDetailPage />);
    expect(await screen.findByText(/Record not found/i)).toBeInTheDocument();
  });

  it('Given an approved PR, When it loads, Then the title and Create PO primary action show', async () => {
    render(<PRDetailPage />);
    expect(await screen.findByRole('heading', { name: '#PR-ABCDEF12' })).toBeTruthy();
    expect(screen.getByText('Create PO from this PR')).toBeTruthy();
  });

  it('Given the PR is loading, When rendered, Then the skeleton slot shows', () => {
    mockGetPRDetail.mockReturnValue(new Promise(() => {}));
    const { container } = render(<PRDetailPage />);
    expect(container.querySelector('[data-slot="loading"]')).toBeTruthy();
  });

  it('Given a PR with no approval gates, When it loads, Then the empty workflow message shows', async () => {
    render(<PRDetailPage />);
    expect(await screen.findByText('No approval workflow configured')).toBeTruthy();
  });

  it('Given a pending gate, When Approve is clicked, Then approvePR is called with the gate name', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ status: 'pending_approval', approval_gates: [{ id: 'g1', gate_name: 'mgr', gate_level: 1, status: 'pending' }] }));
    mockApprovePR.mockResolvedValue({});
    render(<PRDetailPage />);
    fireEvent.click(await screen.findByText('Approve'));
    await waitFor(() => expect(mockApprovePR).toHaveBeenCalledWith('abcdef12-0000-0000-0000-000000000000', expect.objectContaining({ gate_name: 'mgr', status: 'approved' })));
  });

  it('Given a pending-approval PR, When it loads, Then Create PO and Close PR actions are hidden', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ status: 'pending_approval' }));
    render(<PRDetailPage />);
    await screen.findByRole('heading', { name: '#PR-ABCDEF12' });
    expect(screen.queryByText('Create PO from this PR')).toBeNull();
    expect(screen.queryByText('Close PR')).toBeNull();
  });

  it('Given an approved PR, When Create PO is clicked, Then it navigates to /procurement/po with the payload', async () => {
    render(<PRDetailPage />);
    fireEvent.click(await screen.findByText('Create PO from this PR'));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/procurement/po', { state: { convertFromPR: { is_fully_converted: false } } }));
  });

  it('Given a PR raised from a sales order UUID, When the Overview renders, Then Origin shows the short reference, not the full UUID', async () => {
    const soId = 'ac0dedec-31d4-4a72-a954-86dbc4581724';
    mockGetPRDetail.mockResolvedValue(makePR({ source_module: 'crm', source_id: soId, source_version: 1 }));
    render(<PRDetailPage />);
    expect(await screen.findByText(/ac0dedec/)).toBeTruthy();
    expect(screen.queryByText(new RegExp(soId))).toBeNull();
  });

  it('Given a long description and an origin, When the Overview renders, Then each sits in a full-width (span 2) row', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ description: 'x'.repeat(200), source_module: 'crm', source_id: 'ac0dedec-31d4-4a72-a954-86dbc4581724' }));
    render(<PRDetailPage />);
    const desc = (await screen.findByText('Description')).closest('div');
    const origin = screen.getByText('Origin', { selector: 'dt' }).closest('div');
    const total = screen.getByText('Estimated Total').closest('div');
    for (const row of [desc, origin, total]) expect(row?.className).toContain('sm:col-span-2');
  });

  it('shortSourceRef: Given a UUID, Then 8 chars; Given a human reference, Then unchanged', () => {
    expect(shortSourceRef('ac0dedec-31d4-4a72-a954-86dbc4581724')).toBe('ac0dedec');
    expect(shortSourceRef('SO-2026-00004')).toBe('SO-2026-00004');
  });
  it('Given a PR with a human-readable source reference, When the Overview renders, Then Origin shows it unchanged with the version', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ source_module: 'legacy_module', source_id: 'SO-2026-00004', source_version: 3 }));
    render(<PRDetailPage />);
    expect(await screen.findByText(/SO-2026-00004 v3/)).toBeTruthy();
  });

  it('Given an origin with no source id, When the Overview renders, Then Origin shows the module only, with no "undefined" or "null"', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ source_module: 'legacy_module', source_id: null }));
    render(<PRDetailPage />);
    expect(await screen.findByText('Origin', { selector: 'dt' })).toBeTruthy();
    expect(screen.getByText('legacy_module')).toBeTruthy();
    expect(screen.queryByText(/undefined|null/)).toBeNull();
  });

  it('Given a PR with no origin, When the Overview renders, Then there is no Origin row and the rest still renders', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ source_module: null, source_id: null }));
    render(<PRDetailPage />);
    expect(await screen.findByText('Estimated Total')).toBeTruthy();
    expect(screen.queryByText('Origin')).toBeNull();
  });

  it('Given a PR with no description, When the Overview renders, Then there is no empty Description row', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ description: null }));
    render(<PRDetailPage />);
    expect(await screen.findByText('Estimated Total')).toBeTruthy();
    expect(screen.queryByText('Description')).toBeNull();
    expect(screen.queryByText(/undefined|null/)).toBeNull();
  });

  it('Given a PR with a description and no origin, When the Overview renders, Then Description and Estimated Total still take full-width rows', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ description: 'y'.repeat(150), source_module: null }));
    render(<PRDetailPage />);
    const desc = (await screen.findByText('Description')).closest('div');
    const total = screen.getByText('Estimated Total').closest('div');
    expect(desc?.className).toContain('sm:col-span-2');
    expect(total?.className).toContain('sm:col-span-2');
  });

  it('Given a PR returned for clarification, When the Overview renders, Then the long reason takes a full-width row', async () => {
    mockGetPRDetail.mockResolvedValue(makePR({ status: 'returned', metadata: { returned: { reason: 'z'.repeat(180) } } }));
    render(<PRDetailPage />);
    const row = (await screen.findByText('Returned for clarification')).closest('div');
    expect(row?.className).toContain('sm:col-span-2');
  });

  it('Given short fields like Required Date, When the Overview renders, Then they stay in the normal two-column grid', async () => {
    render(<PRDetailPage />);
    const row = (await screen.findByText('Required Date')).closest('div');
    expect(row?.className).not.toContain('sm:col-span-2');
  });

  it('shortSourceRef: Given a mixed-case UUID, Then 8 chars; Given a short or empty id, Then unchanged', () => {
    expect(shortSourceRef('AC0DEDEC-31D4-4A72-A954-86DBC4581724')).toBe('AC0DEDEC');
    expect(shortSourceRef('abc123')).toBe('abc123');
    expect(shortSourceRef('')).toBe('');
  });
});
