import { lineItemLabel } from '../../utils/lineItemLabel';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { RecordNotFound, NOT_FOUND_ERROR, isNotFoundError } from '../../components/RecordNotFound';
import { CheckCircle, XCircle, Clock, ShoppingCart } from 'lucide-react';
import { procurementService } from '../../services/procurementService';
import { rfqService } from '../../services/rfqService';
import { inventoryService } from '../../services/inventoryService';
import { useActivity, useShellBridge } from '@so360/shell-context';
import {
    toast, getErrorMessage, useConfirm, DetailPageTemplate, Button, Badge, StatusBadge, SectionCard, DescriptionList,
    DataTable, Drawer, EmptyState, Grid, Modal, TextField, FieldGrid, Banner,
} from '@so360/design-system';
import { useInventoryFormatters } from '../../utils/formatters';

interface PRLine {
    id: string;
    item_id: string;
    description: string;
    quantity: number;
    estimated_unit_price: number;
    required_delivery_date?: string;
    converted_quantity?: number;
    remaining_quantity?: number;
    source_module?: string | null;
    source_id?: string | null;
    source_version?: number | null;
    items?: { name: string; sku: string } | null;
}

interface LinkedPO {
    id: string;
    po_number: string;
    status: string;
    total_amount: number;
    created_at: string;
}

interface LinkedRFQ {
    id: string;
    rfq_number: string;
    status: string;
    pr_id?: string;
    created_at: string;
}

interface ApprovalGate {
    id: string;
    gate_name: string;
    gate_level: number;
    status: 'pending' | 'approved' | 'rejected';
    approver?: { full_name: string };
    approver_role_id?: string;
    approved_at?: string;
    comments?: string;
    metadata?: {
        level: number;
        description: string;
        policy_id?: string;
        policy_name?: string;
        approval_mode?: 'SEQUENTIAL' | 'PARALLEL';
        sla_hours?: number;
        sla_deadline?: string;
        escalation_role_id?: string;
        can_delegate?: boolean;
        fallback?: boolean;
    };
}

interface PR {
    id: string;
    status: string;
    description: string;
    justification?: string | null;
    metadata?: { returned?: { reason?: string } } | null;
    required_date: string;
    created_at: string;
    department_id?: string | null;
    requester?: { full_name: string; email: string };
    pr_lines: PRLine[];
    source_module?: string | null;
    source_id?: string | null;
    source_version?: number | null;
    source_change_pending?: boolean;
    linked_pos?: LinkedPO[];
    approval_gates?: ApprovalGate[];
}

const RFQ_FLAG = 'submodule:inventory:rfq';
const RETURN_FLAG = 'action:inventory:procurement:return_pr';
const COVERAGE_FLAG = 'submodule:inventory:demand_coverage';

/** Source ids are UUIDs: show the short form so the Origin reference fits its cell. */
export const shortSourceRef = (id: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? id.slice(0, 8) : id);

/** Route of the originating record, per source module (link shown only when the viewer has that module). */
const SOURCE_ROUTES: Record<string, { label: string; flag: string; path: (id: string) => string }> = {
    manufacturing: { label: 'Manufacturing order', flag: 'module:manufacturing', path: (id) => `/manufacturing/orders/${id}` },
    projects: { label: 'Project', flag: 'module:projects', path: (id) => `/projects/${id}` },
    maintenance: { label: 'Work order', flag: 'module:maintenance', path: (id) => `/maintenance/work-orders/${id}` },
    crm: { label: 'Sales order', flag: 'module:crm', path: (id) => `/crm/sales-orders/${id}` },
    fulfillment: { label: 'Fulfillment order', flag: 'module:fulfillment', path: (id) => `/fulfillment/orders/${id}` },
    inventory: { label: 'Reorder signal', flag: 'module:inventory', path: () => '/inventory/items' },
};

/** Backend demand-validation shape: header keyed by field, lines by index. */
interface PRFieldErrors {
    header?: Record<string, string>;
    lines?: Array<Record<string, string> | null>;
}

interface EditDraft {
    required_date: string;
    description: string;
    justification: string;
    lines: { id: string; label: string; quantity: string; price: string }[];
}

const PRDetailPage = () => {
    const [confirm, confirmDialog] = useConfirm();
    const [inputDialog, setInputDialog] = useState<{ kind: 'reject'; target: string; value: string } | null>(null);
    const { id } = useParams();
    const navigate = useNavigate();
    const { recordActivity } = useActivity();
    const formatters = useInventoryFormatters();
    const [pr, setPr] = useState<PR | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isApproving, setIsApproving] = useState(false);
    const [isLoadingConversion, setIsLoadingConversion] = useState(false);
    const [isCreatingRfq, setIsCreatingRfq] = useState(false);
    const [linkedRfqs, setLinkedRfqs] = useState<LinkedRFQ[]>([]);
    const [departmentName, setDepartmentName] = useState<string | null>(null);
    const shell = useShellBridge() as any;
    const [coverage, setCoverage] = useState<any[] | null>(null);
    const [returnDialog, setReturnDialog] = useState<{ reason: string } | null>(null);
    const [editDialog, setEditDialog] = useState<EditDraft | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<PRFieldErrors | null>(null);
    // Pulse 9f97a34c: editing needs purchase_orders.update (backend PATCH /pr/:id).
    const canEdit = shell?.permissionsLoaded === true && (shell?.hasPermission?.('purchase_orders.update') ?? false);
    const flagOn = (flag: string) => { try { return shell?.isFeatureEnabled?.(flag) === true; } catch { return false; } };
    const rfqEnabled = (() => { try { return shell?.isFeatureEnabled?.(RFQ_FLAG) === true; } catch { return false; } })();

    const fetchLinkedRfqs = async () => {
        if (!id || !rfqEnabled) return;
        try {
            const rows = await rfqService.getRFQs();
            setLinkedRfqs((Array.isArray(rows) ? rows : []).filter((r: LinkedRFQ) => r.pr_id === id));
        } catch {
            setLinkedRfqs([]);
        }
    };

    useEffect(() => { fetchLinkedRfqs(); }, [id, rfqEnabled]);

    const coverageEnabled = (() => { try { return shell?.isFeatureEnabled?.(COVERAGE_FLAG) === true; } catch { return false; } })();
    useEffect(() => {
        if (!id || !coverageEnabled) return;
        procurementService.getCoverage({ pr_id: id }).then((d: any) => setCoverage(d?.rows ?? [])).catch(() => setCoverage(null));
    }, [id, coverageEnabled]);

    useEffect(() => {
        if (id) fetchPR();
    }, [id]);

    const fetchPR = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const data = await procurementService.getPRDetail(id!);
            setPr(data);
        } catch (err: any) {
            setError(isNotFoundError(err) ? NOT_FOUND_ERROR : (err.message || 'Failed to load PR details'));
        } finally {
            setIsLoading(false);
        }
    };

    // The requisition stores only department_id (People Connect owns the name).
    const departmentId = pr?.department_id || null;
    useEffect(() => {
        if (!departmentId) { setDepartmentName(null); return; }
        let cancelled = false;
        Promise.resolve()
            .then(() => inventoryService.listTeams())
            .then((list) => {
                if (!cancelled) setDepartmentName((list || []).find((d) => d.id === departmentId)?.name ?? null);
            })
            .catch(() => { if (!cancelled) setDepartmentName(null); });
        return () => { cancelled = true; };
    }, [departmentId]);

    const handleApprove = async (gateName: string) => {
        if (!id) return;
        setIsApproving(true);
        try {
            await procurementService.approvePR(id, {
                gate_name: gateName,
                status: 'approved',
                comments: 'Approved'
            });
            recordActivity({ eventType: 'inventory.pr.approved', eventCategory: 'financials', description: `Approved PR gate "${gateName}"`, resourceType: 'pr', resourceId: id }).catch(() => {});
            fetchPR();
        } catch (err: any) {
            setError(err.message || 'Failed to approve');
        } finally {
            setIsApproving(false);
        }
    };

    const handleReject = async (gateName: string, reason: string) => {
        if (!reason || !id) return;
        setIsApproving(true);
        try {
            await procurementService.approvePR(id, {
                gate_name: gateName,
                status: 'rejected',
                comments: reason
            });
            fetchPR();
        } catch (err: any) {
            setError(err.message || 'Failed to reject');
        } finally {
            setIsApproving(false);
        }
    };

    const handleCreateRFQ = async () => {
        if (!id || !pr) return;
        const hasActive = linkedRfqs.some(r => r.status !== 'cancelled');
        if (hasActive && !(await confirm({ title: 'RFQ already exists', message: 'An RFQ has already been raised from this requisition. Create another one?', confirmLabel: 'Create another' }))) return;
        setIsCreatingRfq(true);
        try {
            const created = await rfqService.createRFQ({
                title: `RFQ for PR-${pr.id.slice(0, 8).toUpperCase()}`,
                pr_id: pr.id,
                required_date: pr.required_date ? String(pr.required_date).slice(0, 10) : undefined,
                items: (pr.pr_lines || []).map(l => ({
                    item_id: l.item_id || undefined,
                    pr_line_id: l.id,
                    description: l.description || undefined,
                    quantity: l.quantity,
                    target_unit_price: l.estimated_unit_price || undefined,
                    required_delivery_date: l.required_delivery_date || pr.required_date || undefined,
                })),
            });
            toast.success(`RFQ ${created?.rfq_number || ''} created`);
            if (created?.id) navigate(`/procurement/rfq/${created.id}`);
            else fetchLinkedRfqs();
        } catch (err: any) {
            toast.error(getErrorMessage(err, 'Failed to create RFQ'));
        } finally {
            setIsCreatingRfq(false);
        }
    };

    const submitInputDialog = async () => {
        if (!inputDialog) return;
        const value = inputDialog.value.trim();
        if (!value) return;
        const { target } = inputDialog;
        setInputDialog(null);
        await handleReject(target, value);
    };

    const handleCreatePO = async () => {
        if (!id) return;
        setIsLoadingConversion(true);
        try {
            const payload = await procurementService.getConversionPayload(id);
            if (payload.is_fully_converted) {
                toast.warning('This PR has been fully converted. All line quantities are already covered by existing Purchase Orders.');
                return;
            }
            navigate('/procurement/po', { state: { convertFromPR: payload } });
        } catch (err: any) {
            toast.error(getErrorMessage(err, 'Failed to prepare conversion'));
        } finally {
            setIsLoadingConversion(false);
        }
    };

    const handleSubmitPR = async () => {
        if (!id) return;
        setIsLoading(true);
        try {
            await procurementService.submitPR(id);
            toast.success('Requisition submitted for approval');
            await fetchPR();
        } catch (err: any) {
            toast.error(getErrorMessage(err, 'Failed to submit the requisition'));
            // Show the backend's per-field reasons on the fields themselves.
            if (err?.fieldErrors && canEdit) {
                openEdit();
                setFieldErrors(err.fieldErrors);
            }
            setIsLoading(false);
        }
    };

    const openEdit = () => {
        if (!pr) return;
        setFieldErrors(null);
        setEditDialog({
            required_date: pr.required_date ? String(pr.required_date).slice(0, 10) : '',
            description: pr.description || '',
            justification: pr.justification || '',
            lines: (pr.pr_lines || []).map((l) => ({
                id: l.id,
                label: l.items?.name || l.description || 'Item',
                quantity: String(l.quantity ?? ''),
                price: String(l.estimated_unit_price ?? ''),
            })),
        });
    };

    const saveEdit = async () => {
        if (!id || !editDialog) return;
        const badLine = editDialog.lines.find((l) => !(parseFloat(l.quantity) > 0) || !(parseFloat(l.price || '0') >= 0));
        if (badLine) {
            toast.warning(`Check "${badLine.label}": quantity must be greater than 0 and price cannot be negative.`);
            return;
        }
        setIsSaving(true);
        try {
            await procurementService.updatePR(id, {
                required_date: editDialog.required_date || undefined,
                description: editDialog.description || undefined,
                justification: editDialog.justification || undefined,
                lines: editDialog.lines.map((l) => ({
                    id: l.id,
                    quantity: parseFloat(l.quantity),
                    estimated_unit_price: parseFloat(l.price || '0'),
                })),
            });
            setEditDialog(null);
            setFieldErrors(null);
            toast.success('Requisition updated');
            await fetchPR();
        } catch (err: any) {
            setFieldErrors(err?.fieldErrors ?? null);
            toast.error(getErrorMessage(err, 'Failed to update the requisition'));
        } finally {
            setIsSaving(false);
        }
    };

    const submitReturn = async () => {
        if (!id || !returnDialog?.reason.trim()) return;
        try {
            await procurementService.returnPR(id, returnDialog.reason.trim());
            setReturnDialog(null);
            toast.success('Returned to the requester for clarification');
            await fetchPR();
        } catch (err: any) {
            toast.error(getErrorMessage(err, 'Failed to return the requisition'));
        }
    };

    const handleClosePR = async () => {
        if (!id) return;
        if (!(await confirm({ title: 'Close requisition', message: 'Are you sure you want to close this Purchase Requisition? ' +
            'Closed PRs cannot be reopened or converted to additional POs.', intent: 'danger', confirmLabel: 'Close' }))) return;

        setIsLoading(true);
        try {
            await procurementService.closePR(id);
            await fetchPR(); // Refresh data
            toast.success('Purchase Requisition closed successfully');
        } catch (err: any) {
            toast.error(getErrorMessage(err, 'Failed to close PR'));
        } finally {
            setIsLoading(false);
        }
    };

    const STATUS_TONES: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'primary' | 'info'> = {
        approved: 'success', pending_approval: 'warning', rejected: 'danger', converted_to_po: 'primary',
        draft: 'neutral', submitted: 'info', returned: 'warning',
        partially_converted: 'info', fully_converted: 'primary', closed: 'neutral',
    };

    const canConvert = pr && ['approved', 'partially_converted', 'converted_to_po'].includes(pr.status);
    const canClose = pr && ['approved', 'partially_converted', 'fully_converted', 'converted_to_po'].includes(pr.status);

    const totalAmount = pr?.pr_lines?.reduce((sum, line) =>
        sum + (line.quantity * line.estimated_unit_price), 0) || 0;

    if (isLoading) {
        return <DetailPageTemplate trail={[{ label: 'Purchase Requisitions', onClick: () => navigate('/procurement/pr') }]} title="Purchase Requisition" loading>{null}</DetailPageTemplate>;
    }

    if (!pr && (error === NOT_FOUND_ERROR || !error)) {
        return (
            <DetailPageTemplate trail={[{ label: 'Purchase Requisitions', onClick: () => navigate('/procurement/pr') }]} title="Purchase Requisition">
                <RecordNotFound listPath="/procurement/pr" listLabel="PRs" />
            </DetailPageTemplate>
        );
    }

    if (error || !pr) {
        // Keep the page shell (title) around the not-found state so the route settles with a real page, not a bare fragment.
        return (
            <DetailPageTemplate trail={[{ label: 'Purchase Requisitions', onClick: () => navigate('/procurement/pr') }]} title="Purchase Requisition">
                <EmptyState
                    title={error || 'PR not found'}
                    action={{ label: 'Back to PRs', onClick: () => navigate('/procurement/pr') }}
                />
            </DetailPageTemplate>
        );
    }

    const gates = pr.approval_gates || [];
    const firstMeta = gates[0]?.metadata;
    const statusText = pr.status.replace(/_/g, ' ');

    const originLabel = (module?: string | null, sourceId?: string | null, version?: number | null, changePending?: boolean) => {
        const route = module ? SOURCE_ROUTES[module] : undefined;
        const text = `${route?.label || module}${sourceId ? ` ${shortSourceRef(sourceId)}` : ''}${version ? ` v${version}` : ''}`;
        const linkable = !!(route && sourceId && flagOn(route.flag));
        return (
            <span className="inline-flex flex-wrap items-center gap-2">
                {linkable ? <Button variant="ghost" size="sm" onClick={() => navigate(route!.path(sourceId!))}>{text}</Button> : <span>{text}</span>}
                {changePending && <Badge tone="warning">Source changed - review</Badge>}
            </span>
        );
    };

    const overview = [
        { label: 'Requester', value: pr.requester?.full_name || 'System' },
        pr.department_id ? { label: 'Department', value: departmentName || 'Department assigned' } : null,
        { label: 'Required Date', value: pr.required_date ? formatters.formatDate(pr.required_date) : 'Not set' },
        { label: 'Created', value: formatters.formatDateTime(pr.created_at) },
        // Long free text and references get a full-width row so they never collide with the neighbouring cell.
        pr.description ? { label: 'Description', value: pr.description, span: 2 } : null,
        pr.status === 'returned' && pr.metadata?.returned?.reason ? { label: 'Returned for clarification', value: pr.metadata.returned.reason, span: 2 } : null,
        pr.source_module ? { label: 'Origin', value: originLabel(pr.source_module, pr.source_id, pr.source_version, pr.source_change_pending), span: 2 } : null,
        { label: 'Estimated Total', value: `${formatters.formatCurrency(totalAmount)} (${pr.pr_lines?.length || 0} line items)`, span: 2 },
    ].filter(Boolean) as { label: string; value: React.ReactNode; span?: number }[];


    // Header errors for fields that are not editable in this drawer (e.g. cost allocation) still need to be seen.
    const SHOWN_HEADER_FIELDS = ['required_date', 'description', 'justification'];
    const otherHeaderErrors = Object.entries(fieldErrors?.header ?? {})
        .filter(([k]) => !SHOWN_HEADER_FIELDS.includes(k))
        .map(([, m]) => String(m));

    const primaryAction = canConvert ? (
        <Button onClick={handleCreatePO} disabled={isLoadingConversion}>
            <ShoppingCart size={16} /> {isLoadingConversion ? 'Preparing...' : 'Create PO from this PR'}
        </Button>
    ) : undefined;

    const secondaryList: React.ReactNode[] = [];
    if (pr.status === 'approved' && rfqEnabled) {
        secondaryList.push(<Button key="rfq" variant="secondary" onClick={handleCreateRFQ} disabled={isCreatingRfq}>{isCreatingRfq ? 'Creating RFQ...' : 'Create RFQ'}</Button>);
    }
    if (canClose && pr.status !== 'closed') {
        secondaryList.push(<Button key="close" variant="secondary" onClick={handleClosePR} disabled={isLoading}>Close PR</Button>);
    }
    if (['draft', 'returned'].includes(pr.status)) {
        if (canEdit) secondaryList.push(<Button key="edit" variant="secondary" onClick={openEdit} disabled={isLoading}>Edit requisition</Button>);
        secondaryList.push(<Button key="submit" variant="secondary" onClick={handleSubmitPR} disabled={isLoading}>Submit for approval</Button>);
    }
    if (pr.status === 'pending_approval' && flagOn(RETURN_FLAG)) {
        secondaryList.push(<Button key="return" variant="secondary" onClick={() => setReturnDialog({ reason: '' })}>Return for clarification</Button>);
    }
    const secondaryActions = secondaryList.length ? secondaryList : undefined;

    return (
        <DetailPageTemplate
            trail={[{ label: 'Purchase Requisitions', onClick: () => navigate('/procurement/pr') }]}
            title={`#PR-${pr.id.slice(0, 8).toUpperCase()}`}
            status={<StatusBadge status={statusText} map={{ [statusText]: STATUS_TONES[pr.status] || 'neutral' }} />}
            primaryAction={primaryAction}
            secondaryActions={secondaryActions}
        >
            {confirmDialog}
            <Modal
                open={!!inputDialog}
                onClose={() => setInputDialog(null)}
                size="sm"
                name="pr-input-dialog"
                title="Reject approval gate"
                footer={(
                    <>
                        <Button variant="secondary" onClick={() => setInputDialog(null)}>Cancel</Button>
                        <Button variant="danger" onClick={submitInputDialog} disabled={!inputDialog?.value.trim()}>
                            Reject
                        </Button>
                    </>
                )}
            >
                <TextField
                    name="pr-input-dialog-value"
                    label="Rejection reason"
                    type="text"
                    value={inputDialog?.value ?? ''}
                    onChange={(e) => setInputDialog((d) => (d ? { ...d, value: e.target.value } : d))}
                    autoFocus
                />
            </Modal>
            <Drawer
                isOpen={!!editDialog}
                onClose={() => { setEditDialog(null); setFieldErrors(null); }}
                size="form"
                name="pr-edit-dialog"
                title="Edit requisition"
                footer={(
                    <>
                        <Button variant="secondary" onClick={() => { setEditDialog(null); setFieldErrors(null); }}>Cancel</Button>
                        <Button onClick={saveEdit} disabled={isSaving}>{isSaving ? 'Saving...' : 'Save changes'}</Button>
                    </>
                )}
            >
                <div className="space-y-nb-3">
                    {otherHeaderErrors.length > 0 && (
                        <Banner variant="warning" title="Fix before submitting" data-testid="pr-edit-other-errors">
                            {otherHeaderErrors.join('; ')}
                        </Banner>
                    )}
                    <FieldGrid columns={2}>
                        <TextField
                            name="pr-edit-required-date"
                            label="Required Date"
                            type="date"
                            error={fieldErrors?.header?.required_date}
                            value={editDialog?.required_date ?? ''}
                            onChange={(e: any) => setEditDialog((d) => (d ? { ...d, required_date: e.target.value } : d))}
                        />
                        <TextField
                            name="pr-edit-description"
                            label="Description"
                            type="text"
                            error={fieldErrors?.header?.description}
                            value={editDialog?.description ?? ''}
                            onChange={(e: any) => setEditDialog((d) => (d ? { ...d, description: e.target.value } : d))}
                        />
                    </FieldGrid>
                    <TextField
                        name="pr-edit-justification"
                        label="Justification"
                        type="text"
                        error={fieldErrors?.header?.justification}
                        value={editDialog?.justification ?? ''}
                        onChange={(e: any) => setEditDialog((d) => (d ? { ...d, justification: e.target.value } : d))}
                    />
                    {(editDialog?.lines ?? []).map((l, i) => (
                        <FieldGrid key={l.id} columns={2}>
                            <TextField
                                name={`pr-edit-qty-${i}`}
                                label={`${l.label} - Quantity`}
                                type="number"
                                error={fieldErrors?.lines?.[i]?.quantity}
                                value={l.quantity}
                                onChange={(e: any) => setEditDialog((d) => (d ? { ...d, lines: d.lines.map((x) => (x.id === l.id ? { ...x, quantity: e.target.value } : x)) } : d))}
                            />
                            <TextField
                                name={`pr-edit-price-${i}`}
                                label={`${l.label} - Est. Price`}
                                type="number"
                                error={fieldErrors?.lines?.[i]?.estimated_unit_price}
                                value={l.price}
                                onChange={(e: any) => setEditDialog((d) => (d ? { ...d, lines: d.lines.map((x) => (x.id === l.id ? { ...x, price: e.target.value } : x)) } : d))}
                            />
                        </FieldGrid>
                    ))}
                </div>
            </Drawer>
            <Modal
                open={!!returnDialog}
                onClose={() => setReturnDialog(null)}
                size="sm"
                name="pr-return-dialog"
                title="Return for clarification"
                footer={(
                    <>
                        <Button variant="secondary" onClick={() => setReturnDialog(null)}>Cancel</Button>
                        <Button onClick={submitReturn} disabled={!returnDialog?.reason.trim()}>Return to requester</Button>
                    </>
                )}
            >
                <TextField
                    name="pr-return-dialog-reason"
                    label="What needs clarifying?"
                    type="text"
                    value={returnDialog?.reason ?? ''}
                    onChange={(e) => setReturnDialog((d) => (d ? { ...d, reason: e.target.value } : d))}
                    autoFocus
                />
            </Modal>
            <Grid>
                <Grid.Item span={4} className="space-y-6">
                    <SectionCard title="Overview"><DescriptionList items={overview} /></SectionCard>
                </Grid.Item>

                <Grid.Item span={8} className="space-y-6">
                    {coverageEnabled && coverage && coverage.length > 0 && (
                        <SectionCard title="Coverage" actions={<Button variant="ghost" size="sm" onClick={() => navigate('/procurement/coverage')}>Open workbench</Button>}>
                            <DataTable
                                data-testid="pr-coverage-table"
                                rows={coverage}
                                rowKey={(c: any) => c.pr_line_id}
                                columns={[
                                    { key: 'line', header: 'Line', render: (c: any) => c.line?.description || c.line?.item_id || c.pr_line_id.slice(0, 8) },
                                    { key: 'gross', header: 'Gross', align: 'right', render: (c: any) => c.gross_qty },
                                    { key: 'covered', header: 'Covered', align: 'right', render: (c: any) => Number(c.available_qty) + Number(c.inbound_confirmed_qty) },
                                    { key: 'net', header: 'To buy', align: 'right', render: (c: any) => c.net_purchase_qty },
                                    { key: 'status', header: 'Status', render: (c: any) => <span className="inline-flex gap-2">{String(c.status).replace(/_/g, ' ')}{c.stale && <Badge tone="warning">Stale</Badge>}</span> },
                                ]}
                            />
                        </SectionCard>
                    )}
                    <SectionCard title="Requested Items">
                        <DataTable
                            data-testid="pr-lines-table"
                            rows={pr.pr_lines || []}
                            rowKey={(line: PRLine) => line.id}
                            columns={[
                                {
                                    key: 'item', header: 'Item',
                                    render: (line: PRLine) => {
                                        const label = lineItemLabel(line);
                                        return (
                                            <>
                                                <span className={label.unresolved ? 'text-fg-muted italic' : 'text-fg font-medium'}>{label.name}</span>
                                                {label.sku && <span className="block text-xs text-fg-subtle font-mono">{label.sku}</span>}
                                                {label.unresolved && label.ref && <span className="block text-xs text-fg-subtle font-mono">Ref {label.ref}</span>}
                                            </>
                                        );
                                    },
                                },
                                { key: 'qty', header: 'Qty', align: 'center', render: (line: PRLine) => line.quantity },
                                ...(pr.source_module ? [{
                                    key: 'origin', header: 'Origin',
                                    render: (line: PRLine) => line.source_module
                                        ? originLabel(line.source_module, line.source_id, line.source_version, pr.source_change_pending && (pr.source_version ?? 0) > (line.source_version ?? 0))
                                        : <span className="text-fg-subtle">-</span>,
                                }] : []),
                                {
                                    key: 'converted', header: 'Converted', align: 'center',
                                    render: (line: PRLine) => {
                                        const converted = line.converted_quantity || 0;
                                        const tone = converted >= line.quantity ? 'text-success' : converted > 0 ? 'text-warning' : 'text-fg-subtle';
                                        return <span className={`font-mono font-bold text-sm ${tone}`}>{converted}/{line.quantity}</span>;
                                    },
                                },
                                { key: 'price', header: 'Est. Price', align: 'right', render: (line: PRLine) => formatters.formatCurrency(line.estimated_unit_price) },
                                {
                                    key: 'subtotal', header: 'Subtotal', align: 'right',
                                    render: (line: PRLine) => <span className="font-bold">{formatters.formatCurrency(line.quantity * line.estimated_unit_price)}</span>,
                                },
                            ]}
                        />
                    </SectionCard>

                    <SectionCard
                        title={`Approval Workflow${firstMeta?.policy_name ? ` (${firstMeta.policy_name})` : ''}`}
                        actions={firstMeta?.approval_mode ? <Badge tone={firstMeta.approval_mode === 'PARALLEL' ? 'info' : 'primary'}>{firstMeta.approval_mode}</Badge> : undefined}
                    >
                        <div className="space-y-3">
                            {gates.length > 0 ? gates.map((gate, idx) => {
                                const slaDeadline = gate.metadata?.sla_deadline ? new Date(gate.metadata.sla_deadline) : null;
                                const now = new Date();
                                const isOverdue = !!slaDeadline && now > slaDeadline && gate.status === 'pending';
                                const hoursRemaining = slaDeadline
                                    ? Math.max(0, Math.floor((slaDeadline.getTime() - now.getTime()) / 3600000))
                                    : null;
                                const GateIcon = gate.status === 'approved' ? CheckCircle : gate.status === 'rejected' ? XCircle : Clock;
                                const iconTone = gate.status === 'approved' ? 'text-success' : gate.status === 'rejected' || isOverdue ? 'text-danger' : 'text-warning';

                                return (
                                    <div key={idx} className={`flex items-center justify-between gap-3 p-3 rounded-lg border ${isOverdue ? 'border-danger' : 'border-line'}`}>
                                        <div className="flex items-center gap-3 flex-1">
                                            <GateIcon size={20} className={iconTone} />
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-fg font-medium">{gate.metadata?.description || `Level ${gate.gate_level}`}</span>
                                                    {gate.metadata?.fallback && <Badge tone="warning">DEFAULT</Badge>}
                                                </div>
                                                {gate.approver && (
                                                    <span className="block text-xs text-fg-subtle">
                                                        {gate.approver.full_name}
                                                        {gate.approved_at && ` - ${formatters.formatDate(gate.approved_at)}`}
                                                    </span>
                                                )}
                                                {gate.comments && <span className="block text-xs text-fg-muted italic mt-1">"{gate.comments}"</span>}
                                                {gate.status === 'pending' && gate.metadata?.sla_hours && (
                                                    <div className={`mt-2 text-xs ${isOverdue ? 'text-danger' : hoursRemaining && hoursRemaining < 8 ? 'text-warning' : 'text-fg-muted'}`}>
                                                        {isOverdue
                                                            ? <span className="font-bold">OVERDUE by {Math.abs(hoursRemaining || 0)}h</span>
                                                            : <span>Due in {hoursRemaining}h (SLA: {gate.metadata.sla_hours}h)</span>}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        {gate.status === 'pending' && (
                                            <div className="flex gap-2">
                                                <Button size="sm" onClick={() => handleApprove(gate.gate_name)} disabled={isApproving}>Approve</Button>
                                                <Button size="sm" variant="danger" onClick={() => setInputDialog({ kind: 'reject', target: gate.gate_name, value: '' })} disabled={isApproving}>Reject</Button>
                                            </div>
                                        )}
                                        {isOverdue && gate.metadata?.escalation_role_id && <Badge tone="danger">Will escalate</Badge>}
                                    </div>
                                );
                            }) : (
                                <p className="text-center py-6 text-fg-subtle">No approval workflow configured</p>
                            )}
                        </div>
                        {firstMeta?.approval_mode === 'PARALLEL' && (
                            <p className="mt-4 text-xs text-fg-muted">
                                <span className="font-bold">Parallel Approval:</span> All steps can be approved simultaneously.
                            </p>
                        )}
                    </SectionCard>

                    {linkedRfqs.length > 0 && (
                        <SectionCard title="Linked RFQs">
                            <DataTable
                                data-testid="pr-linked-rfqs"
                                rows={linkedRfqs}
                                rowKey={(r: LinkedRFQ) => r.id}
                                onRowClick={(r: LinkedRFQ) => navigate(`/procurement/rfq/${r.id}`)}
                                columns={[
                                    { key: 'rfq', header: 'RFQ', render: (r: LinkedRFQ) => <span className="text-fg font-bold">{r.rfq_number}</span> },
                                    { key: 'status', header: 'Status', render: (r: LinkedRFQ) => <Badge tone={r.status === 'awarded' ? 'success' : r.status === 'cancelled' ? 'danger' : r.status === 'sent' ? 'primary' : 'neutral'}>{r.status}</Badge> },
                                ]}
                            />
                        </SectionCard>
                    )}

                    {pr.linked_pos && pr.linked_pos.length > 0 && (
                        <SectionCard title="Linked Purchase Orders">
                            <DataTable
                                data-testid="pr-linked-pos"
                                rows={pr.linked_pos}
                                rowKey={(po: LinkedPO) => po.id}
                                onRowClick={(po: LinkedPO) => navigate(`/procurement/po/${po.id}`)}
                                columns={[
                                    {
                                        key: 'po', header: 'PO',
                                        render: (po: LinkedPO) => (
                                            <>
                                                <span className="text-fg font-bold">#{po.po_number}</span>
                                                <span className="block text-xs text-fg-subtle">Created {formatters.formatDate(po.created_at)}</span>
                                            </>
                                        ),
                                    },
                                    {
                                        key: 'status', header: 'Status',
                                        render: (po: LinkedPO) => <Badge tone={po.status === 'sent' ? 'primary' : po.status === 'received' ? 'success' : 'neutral'}>{po.status}</Badge>,
                                    },
                                    {
                                        key: 'total', header: 'Total', align: 'right',
                                        render: (po: LinkedPO) => <span className="font-mono font-bold">{formatters.formatCurrency(parseFloat(String(po.total_amount || 0)))}</span>,
                                    },
                                ]}
                            />
                        </SectionCard>
                    )}
                </Grid.Item>
            </Grid>
        </DetailPageTemplate>
    );
};

export default PRDetailPage;
