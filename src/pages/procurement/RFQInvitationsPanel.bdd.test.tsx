import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockAck = vi.fn();
const mockResend = vi.fn();
const mockRemind = vi.fn();
vi.mock('../../services/rfqService', () => ({
    rfqService: {
        acknowledgeVendor: (...a: any[]) => mockAck(...a), resendToVendor: (...a: any[]) => mockResend(...a),
        sendReminders: (...a: any[]) => mockRemind(...a), requestVendorException: vi.fn(),
    },
}));
vi.mock('../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatDate: (d: string) => d ?? '' }) }));

import RFQInvitationsPanel from './RFQInvitationsPanel';

const rfq = {
    id: 'rfq-1', status: 'sent',
    rfq_vendors: [
        { id: 'r1', vendor_id: 'v1', vendor_name: 'Acme', status: 'invited', delivery_status: 'sent', sent_rfq_version: 1, reminder_count: 0, eligibility_decision: 'eligible' },
        { id: 'r2', vendor_id: 'v2', vendor_name: 'Beta', status: 'invited', delivery_status: 'failed', delivery_error: 'smtp down', sent_rfq_version: null, reminder_count: 2, eligibility_decision: 'ineligible', eligibility_reason_codes: ['DOCUMENT_EXPIRED'] },
    ],
};

beforeEach(() => { vi.clearAllMocks(); mockAck.mockResolvedValue({}); mockRemind.mockResolvedValue({}); });

describe('RFQInvitationsPanel', () => {
    it('Given per-vendor outcomes, When rendered, Then delivery, version, reminders and eligibility show per vendor', () => {
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('smtp down')).toBeInTheDocument();
        expect(screen.getByText('v1')).toBeInTheDocument();
        expect(screen.getByText('DOCUMENT_EXPIRED')).toBeInTheDocument();
    });

    it('Given a delivered invitation, When Mark acknowledged is clicked, Then the API is called and the RFQ refreshes', async () => {
        const onChanged = vi.fn();
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={onChanged} />);
        fireEvent.click(screen.getByText('Mark acknowledged'));
        await waitFor(() => expect(mockAck).toHaveBeenCalledWith('rfq-1', 'v1'));
        await waitFor(() => expect(onChanged).toHaveBeenCalled());
    });

    it('Given an ineligible vendor, When listed, Then an exception can be requested', () => {
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('Request exception')).toBeInTheDocument();
    });

    it('Given a cancelled RFQ, When listed, Then no actions are offered', () => {
        render(<RFQInvitationsPanel rfq={{ ...rfq, status: 'cancelled' }} canAct={false} onChanged={vi.fn()} />);
        expect(screen.queryByText('Resend')).toBeNull();
        expect(screen.queryByText(/Send reminders/)).toBeNull();
    });

    it('Given a vendor whose delivery failed, When listed, Then status reads failed (not invited) and Retry re-sends', async () => {
        const onChanged = vi.fn();
        mockResend.mockResolvedValue({});
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={onChanged} />);
        expect(screen.getAllByText('failed').length).toBeGreaterThan(0);
        expect(screen.getAllByText('invited')).toHaveLength(1);
        fireEvent.click(screen.getByText('Retry'));
        await waitFor(() => expect(mockResend).toHaveBeenCalledWith('rfq-1', 'v2'));
    });

    it('Given a draft RFQ whose send failed, When listed, Then the failed vendor still offers Retry', () => {
        render(<RFQInvitationsPanel rfq={{ ...rfq, status: 'draft' }} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('Retry')).toBeInTheDocument();
    });

    it('Given an RFQ closed for responses, When a failed vendor is listed, Then no Retry is offered (the API refuses it)', () => {
        render(<RFQInvitationsPanel rfq={{ ...rfq, status: 'closed_for_responses' }} canAct onChanged={vi.fn()} />);
        expect(screen.queryByText('Retry')).not.toBeInTheDocument();
    });

    it('Given a vendor delivered successfully, When listed, Then it keeps the invited status', () => {
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('invited')).toBeInTheDocument();
    });
    const failedVendor = (over: any = {}) => ({ id: 'r9', vendor_id: 'v9', vendor_name: 'Gamma', status: 'invited', delivery_status: 'failed', delivery_error: 'mailbox full', reminder_count: 0, ...over });
    const withVendors = (status: string, vendors: any[]) => ({ id: 'rfq-1', status, rfq_vendors: vendors });

    it('Given a bounced invitation on a sent RFQ, When listed, Then it reads failed and offers Retry', () => {
        render(<RFQInvitationsPanel rfq={withVendors('sent', [failedVendor({ delivery_status: 'bounced' })])} canAct onChanged={vi.fn()} />);
        expect(screen.getAllByText('failed').length).toBeGreaterThan(0);
        expect(screen.queryByText('invited')).toBeNull();
        expect(screen.getByText('Retry')).toBeInTheDocument();
    });

    it('Given an approved RFQ with a failed invitation, When listed, Then Retry is offered', () => {
        render(<RFQInvitationsPanel rfq={withVendors('approved', [failedVendor()])} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('Retry')).toBeInTheDocument();
    });

    it.each(['closed', 'closed_for_responses', 'evaluation', 'pending_approval', 'awarded', 'cancelled'])(
        'Given a %s RFQ with a failed invitation, When listed, Then neither Retry nor Resend is offered',
        (status) => {
            render(<RFQInvitationsPanel rfq={withVendors(status, [failedVendor()])} canAct onChanged={vi.fn()} />);
            expect(screen.queryByText('Retry')).toBeNull();
            expect(screen.queryByText('Resend')).toBeNull();
        },
    );

    it('Given a failed invitation, When the viewer cannot act, Then no Retry is offered', () => {
        render(<RFQInvitationsPanel rfq={withVendors('draft', [failedVendor()])} canAct={false} onChanged={vi.fn()} />);
        expect(screen.queryByText('Retry')).toBeNull();
    });

    it('Given a sent RFQ with a failed vendor, When listed, Then the failed vendor gets Retry (not Resend) and a delivered vendor gets Resend', () => {
        render(<RFQInvitationsPanel rfq={rfq} canAct onChanged={vi.fn()} />);
        expect(screen.getAllByText('Retry')).toHaveLength(1);
        expect(screen.getAllByText('Resend')).toHaveLength(1);
    });

    it('Given a vendor that declined and whose delivery had failed, When listed, Then its status stays declined and no Retry shows', () => {
        render(<RFQInvitationsPanel rfq={withVendors('sent', [failedVendor({ status: 'declined' })])} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('declined')).toBeInTheDocument();
        expect(screen.queryByText('Retry')).toBeNull();
    });

    it('Given a pending delivery that is not failed, When listed on a draft RFQ, Then it still reads invited with no Retry', () => {
        render(<RFQInvitationsPanel rfq={withVendors('draft', [failedVendor({ delivery_status: 'pending', delivery_error: null })])} canAct onChanged={vi.fn()} />);
        expect(screen.getByText('invited')).toBeInTheDocument();
        expect(screen.queryByText('Retry')).toBeNull();
    });

    it('Given a Retry that the API refuses, When clicked, Then the RFQ is not refreshed and Retry stays available', async () => {
        const onChanged = vi.fn();
        mockResend.mockRejectedValue(new Error('A closed RFQ cannot be re-sent'));
        render(<RFQInvitationsPanel rfq={withVendors('draft', [failedVendor()])} canAct onChanged={onChanged} />);
        fireEvent.click(screen.getByText('Retry'));
        await waitFor(() => expect(mockResend).toHaveBeenCalledWith('rfq-1', 'v9'));
        expect(onChanged).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByText('Retry')).not.toBeDisabled());
    });

    it('Given a successful Retry, When clicked, Then the RFQ is refreshed once', async () => {
        const onChanged = vi.fn();
        mockResend.mockResolvedValue({});
        render(<RFQInvitationsPanel rfq={withVendors('draft', [failedVendor()])} canAct onChanged={onChanged} />);
        fireEvent.click(screen.getByText('Retry'));
        await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    });
});
