import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useBusinessSettings, useShellBridge } from '@so360/shell-context';
import {
    Alert, Button, Combobox, CurrencyInput, DataTable, DatePicker, DescriptionList, EmptyState, FieldGrid, FieldGridItem,
    FileUpload, FormPageTemplate, FormSection, Link, Select, Stack, Text, TextField,
    type DataTableColumn,
} from '@so360/design-system';
import { vendorService } from '../../services/vendorService';
import { procurementService } from '../../services/procurementService';
import { inventoryService } from '../../services/inventoryService';
import { mediaService } from '../../services/mediaService';
import { useInventoryFormatters } from '../../utils/formatters';
import type { SupplyType } from '../../utils/vendorInvoiceCalc';
import {
    BILL_ROUND_OFF_FLAG, DEBIT_NOTE_HINT, accountSelectOptions, applyItemToLine, applyRateOverride, applyTaxChoice,
    buildPayload, computeDraft, draftsFromServer, hasErrors, isInvoiceEditable, newLine, supplyLabel, validateForm,
    type FormErrors, type LineDraft, type SelectOption, type TaxCodeOption,
} from '../../utils/vendorInvoiceForm';

const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
const MAX_SIZE = 5 * 1024 * 1024;

/**
 * New / Edit vendor invoice with several lines (Pulse 4ab4225d). Replaces the
 * single-amount modal when submodule:inventory:vendor_invoice_lines is on.
 * Editable while the Accounting bill is draft/pending; read-only afterwards.
 */
const VendorInvoiceFormPage: React.FC = () => {
    const { id: vendorId, invoiceId } = useParams<{ id: string; invoiceId?: string }>();
    const navigate = useNavigate();
    const formatters = useInventoryFormatters();
    const { settings } = useBusinessSettings();
    const shell = useShellBridge() as unknown as { isFeatureEnabled?: (flag: string) => boolean } | null;
    const roundOffEnabled = (() => {
        try { return shell?.isFeatureEnabled?.(BILL_ROUND_OFF_FLAG) === true; } catch { return false; }
    })();
    const isEdit = !!invoiceId;

    const [loading, setLoading] = useState(true);
    const [vendorName, setVendorName] = useState('');
    const [pos, setPos] = useState<Array<{ id: string; po_number: string; status: string; total_amount: number }>>([]);
    const [taxCodes, setTaxCodes] = useState<TaxCodeOption[]>([]);
    const [accountOptions, setAccountOptions] = useState<SelectOption[]>([]);
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceDate, setInvoiceDate] = useState(formatters.businessToday());
    const [dueDate, setDueDate] = useState('');
    const [poId, setPoId] = useState('');
    const [supply, setSupply] = useState<SupplyType>('intra');
    const [supplyHint, setSupplyHint] = useState<string | null>(null);
    const [lines, setLines] = useState<LineDraft[]>([newLine()]);
    const [roundOff, setRoundOff] = useState<number | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [existingAttachment, setExistingAttachment] = useState<string | undefined>();
    const [readOnly, setReadOnly] = useState(false);
    const [blockedReason, setBlockedReason] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({ lines: {} });
    const [serverError, setServerError] = useState<string | null>(null);

    // ── load ────────────────────────────────────────────────────────────────
    useEffect(() => {
        let alive = true;
        (async () => {
            if (!vendorId) return;
            try {
                const [vendor, codes, accounts, ctx, detail] = await Promise.all([
                    vendorService.getVendorDetail(vendorId),
                    inventoryService.getTaxCodes().catch(() => [] as TaxCodeOption[]),
                    procurementService.getBillLineAccountOptions().catch(() => ({ groups: [] as any[], total: 0 })),
                    procurementService.getVendorInvoiceSupplyContext(vendorId).catch(() => null),
                    invoiceId ? procurementService.getVendorInvoiceDetail(invoiceId) : Promise.resolve(null),
                ]);
                if (!alive) return;
                setVendorName(vendor?.name ?? '');
                setPos(vendor?.purchase_orders ?? []);
                setTaxCodes(codes);
                setAccountOptions(accountSelectOptions(accounts?.groups));
                const auto = ctx?.supply_type ?? null;
                if (detail) {
                    setInvoiceNumber(detail.invoice_number ?? '');
                    setInvoiceDate(detail.invoice_date ?? formatters.businessToday());
                    setDueDate(detail.due_date ?? '');
                    setPoId(detail.po_id ?? '');
                    setExistingAttachment(detail.attachment_url ?? undefined);
                    setLines(draftsFromServer(detail.lines, codes));
                    const ro = Number(detail.metadata?.gst?.round_off);
                    setRoundOff(Number.isFinite(ro) && ro !== 0 ? ro : null);
                    setSupply((detail.supply_type ?? auto ?? 'intra') as SupplyType);
                    setReadOnly(!isInvoiceEditable(detail));
                    setBlockedReason(detail.edit_blocked_reason ?? null);
                } else if (auto) {
                    setSupply(auto);
                }
                setSupplyHint(
                    auto
                        ? `From the states on the vendor (${ctx?.vendor_state_code}) and your organization (${ctx?.org_state_code}): ${supplyLabel(auto)}. Change it if the supplier billed differently.`
                        : 'The vendor or organization state is not on file, so choose CGST + SGST or IGST as the supplier billed.',
                );
            } catch (e: any) {
                if (alive) setServerError(e?.message || 'Failed to load the invoice');
            } finally {
                if (alive) setLoading(false);
            }
        })();
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendorId, invoiceId]);

    const calc = useMemo(() => computeDraft(lines, supply, roundOffEnabled ? roundOff : null), [lines, supply, roundOff, roundOffEnabled]);
    const editable = !readOnly;

    const update = useCallback((key: string, fn: (l: LineDraft) => LineDraft) => {
        setLines((prev) => prev.map((l) => (l.key === key ? fn(l) : l)));
    }, []);

    const loadItems = useCallback(async (q: string) => {
        const res: any = await inventoryService.getItems({ search: q, limit: 20 });
        const rows: any[] = Array.isArray(res) ? res : res?.data ?? res?.items ?? [];
        return rows.map((it) => ({ value: it.id, label: it.sku ? `${it.name} (${it.sku})` : it.name, _item: it }));
    }, []);

    const loadAccounts = useCallback(async (q: string) => {
        const res = await procurementService.getBillLineAccountOptions(q);
        return accountSelectOptions(res?.groups);
    }, []);

    // ── submit ──────────────────────────────────────────────────────────────
    const submit = async () => {
        if (saving || !editable) return;
        setServerError(null);
        const found = validateForm(
            { invoiceNumber, invoiceDate, dueDate, poId }, lines, calc, roundOffEnabled ? roundOff : null, { requireNumber: !isEdit },
        );
        setErrors(found);
        if (hasErrors(found)) return;
        setSaving(true);
        try {
            let attachmentUrl = existingAttachment;
            if (file) {
                const orgId = inventoryService.getOrgId();
                if (!orgId) throw new Error('Organization context not available');
                attachmentUrl = (await mediaService.uploadDocument(file, orgId)).url;
            }
            const payload = buildPayload({ invoiceNumber, invoiceDate, dueDate, poId }, lines, supply, calc, attachmentUrl);
            const result = isEdit
                ? await procurementService.updateVendorInvoice(invoiceId!, payload)
                : await procurementService.createVendorInvoice({ vendor_id: vendorId!, invoice_number: invoiceNumber, ...payload } as any);
            navigate(`/vendors/${vendorId}`, { state: { invoiceResult: result } });
        } catch (e: any) {
            if (e?.status === 409) {
                // The server says why (approved bill, waiting on its approver, legacy/payable invoice).
                setReadOnly(true);
                setServerError(e?.message || DEBIT_NOTE_HINT);
            } else {
                setServerError(e?.message || 'Failed to save the invoice');
            }
        } finally {
            setSaving(false);
        }
    };

    // ── line table ──────────────────────────────────────────────────────────
    const taxOptions = [{ value: '', label: 'No GST' }, ...taxCodes.map((t) => ({ value: t.id, label: `${t.name} (${t.rate}%)` }))];
    const columns: DataTableColumn<LineDraft>[] = [
        {
            key: 'item', header: 'Product', alwaysVisible: true, widthClassName: 'w-56',
            render: (l) => (
                <Combobox
                    name={`item_${l.key}`}
                    aria-label="Product"
                    placeholder="Search product (optional)"
                    disabled={!editable}
                    clearable
                    value={l.item_id}
                    options={l.item_id ? [{ value: l.item_id, label: l.description }] : []}
                    loadOptions={loadItems}
                    onChange={(v, opt) => {
                        if (!v || !opt) return update(l.key, (x) => ({ ...x, item_id: null, line_kind: 'custom' }));
                        update(l.key, (x) => applyItemToLine(x, (opt as any)._item, taxCodes));
                    }}
                />
            ),
        },
        {
            key: 'description', header: 'Description', alwaysVisible: true, widthClassName: 'w-56',
            render: (l) => (
                <TextField name={`description_${l.key}`} aria-label="Description" required disabled={!editable}
                    value={l.description} error={errors.lines[l.key]}
                    onChange={(e) => update(l.key, (x) => ({ ...x, description: e.target.value }))} />
            ),
        },
        {
            key: 'hsn_code', header: 'HSN / SAC', hideBelow: 'expanded', widthClassName: 'w-28',
            render: (l) => (
                <TextField name={`hsn_${l.key}`} aria-label="HSN or SAC code" disabled={!editable}
                    value={l.hsn_code} onChange={(e) => update(l.key, (x) => ({ ...x, hsn_code: e.target.value }))} />
            ),
        },
        {
            key: 'quantity', header: 'Qty', align: 'right', widthClassName: 'w-24',
            render: (l) => (
                <TextField name={`quantity_${l.key}`} aria-label="Quantity" type="number" min="0.001" step="0.001" disabled={!editable}
                    value={l.quantity} onChange={(e) => update(l.key, (x) => ({ ...x, quantity: e.target.value }))} />
            ),
        },
        {
            key: 'unit_price', header: 'Price', align: 'right', widthClassName: 'w-32',
            render: (l) => (
                <TextField name={`unit_price_${l.key}`} aria-label="Unit price" type="number" min="0" step="0.01" disabled={!editable}
                    value={l.unit_price} onChange={(e) => update(l.key, (x) => ({ ...x, unit_price: e.target.value }))} />
            ),
        },
        {
            key: 'tax', header: 'GST', widthClassName: 'w-44',
            render: (l) => (
                <Select name={`tax_${l.key}`} aria-label="GST rate" disabled={!editable} value={l.tax_code_id ?? ''} options={taxOptions}
                    onValueChange={(v) => update(l.key, (x) => applyTaxChoice(x, v, taxCodes))} />
            ),
        },
        {
            key: 'rate_override', header: 'GST % override', align: 'right', widthClassName: 'w-28',
            render: (l) => (
                <TextField name={`rate_override_${l.key}`} aria-label="GST percent override" type="number" min="0" max="100" step="0.01"
                    disabled={!editable} value={l.rate_override} placeholder={l.tax_rate !== null ? String(l.tax_rate) : '-'}
                    onChange={(e) => update(l.key, (x) => applyRateOverride(x, e.target.value))} />
            ),
        },
        {
            key: 'account', header: 'Account', widthClassName: 'w-56',
            render: (l) => (
                <Combobox
                    name={`account_${l.key}`}
                    aria-label="Account"
                    placeholder="Default account"
                    disabled={!editable}
                    clearable
                    value={l.account_id}
                    options={accountOptions}
                    loadOptions={loadAccounts}
                    onChange={(v) => update(l.key, (x) => ({ ...x, account_id: v }))}
                />
            ),
        },
        {
            key: 'amount', header: 'Amount', align: 'right', alwaysVisible: true,
            render: (l) => {
                const c = calc.lines[lines.indexOf(l)];
                return <Text weight="medium">{formatters.formatCurrency(c ? c.line_total : 0)}</Text>;
            },
        },
    ];

    const poOptions = [
        { value: '', label: 'No PO (standalone invoice)' },
        ...pos.map((po) => ({ value: po.id, label: `${po.po_number} — ${formatters.formatCurrency(po.total_amount ?? 0)} (${po.status})` })),
    ];

    const money = formatters.formatCurrency;
    const totalsItems = [
        { label: 'Taxable amount', value: money(calc.taxable_amount) },
        ...calc.breakup.map((b) => ({
            label: `${b.component.toUpperCase()} @ ${b.rate}% on ${money(b.taxable)}`,
            value: money(b.amount),
        })),
        { label: 'Total GST', value: money(calc.total_tax) },
        ...(roundOffEnabled && calc.round_off !== 0 ? [{ label: 'Round off', value: money(calc.round_off) }] : []),
        { label: 'Payable', value: <Text weight="medium">{money(calc.total_amount)}</Text> },
    ];

    return (
        <FormPageTemplate
            title={isEdit ? `Invoice ${invoiceNumber}` : 'New vendor invoice'}
            description={vendorName ? `Vendor: ${vendorName}` : undefined}
            trail={[{ label: vendorName || 'Vendor', to: `/vendors/${vendorId}`, onClick: () => navigate(`/vendors/${vendorId}`) }]}
            loading={loading}
            formId="vendor-invoice-form"
            onSubmit={submit}
            onCancel={() => navigate(`/vendors/${vendorId}`)}
            primaryAction={editable ? (
                <Button type="submit" form="vendor-invoice-form" loading={saving} disabled={saving}>
                    {isEdit ? 'Save changes' : 'Create invoice'}
                </Button>
            ) : undefined}
        >
            <Stack gap="region">
                {serverError && <Alert variant="error">{serverError}</Alert>}
                {errors.form && <Alert variant="error">{errors.form}</Alert>}
                {readOnly && !serverError && <Alert variant="warning" title="Read-only">{blockedReason || DEBIT_NOTE_HINT}</Alert>}

                <FormSection title="Invoice">
                    <FieldGrid columns={2}>
                        <FieldGridItem>
                            <TextField name="invoice_number" label="Invoice number" required disabled={isEdit || !editable}
                                value={invoiceNumber} placeholder="e.g. INV-2026-001" onChange={(e) => setInvoiceNumber(e.target.value)} />
                        </FieldGridItem>
                        <FieldGridItem>
                            <Select name="po_id" label="Link to purchase order" disabled={!editable} value={poId} options={poOptions} onValueChange={setPoId} />
                        </FieldGridItem>
                        <FieldGridItem>
                            <DatePicker name="invoice_date" label="Invoice date" required disabled={!editable} value={invoiceDate} onChange={setInvoiceDate} />
                        </FieldGridItem>
                        <FieldGridItem>
                            <DatePicker name="due_date" label="Due date" disabled={!editable} value={dueDate} onChange={setDueDate} />
                        </FieldGridItem>
                        <FieldGridItem>
                            <Select name="supply_type" label="GST charged" disabled={!editable} value={supply} hint={supplyHint ?? undefined}
                                options={[
                                    { value: 'intra', label: supplyLabel('intra') },
                                    { value: 'inter', label: supplyLabel('inter') },
                                ]}
                                onValueChange={(v) => setSupply(v as SupplyType)} />
                        </FieldGridItem>
                    </FieldGrid>
                </FormSection>

                <FormSection title="Line items">
                    <DataTable
                        columns={columns}
                        rows={lines}
                        rowKey={(l) => l.key}
                        rowActions={editable ? (l) => [{
                            label: 'Remove line',
                            onSelect: () => setLines((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== l.key) : prev)),
                        }] : undefined}
                        emptyState={<EmptyState title="No lines yet" />}
                        footer={editable ? (
                            <Button type="button" variant="ghost" size="sm" onClick={() => setLines((p) => [...p, newLine()])}>+ Add line</Button>
                        ) : undefined}
                    />
                </FormSection>

                <FormSection title="Totals">
                    <DescriptionList items={totalsItems} layout="inline" columns={1} bordered data-testid="vendor-invoice-totals" />
                    {roundOffEnabled && (
                        <FieldGrid columns={2}>
                            <FieldGridItem>
                                <CurrencyInput
                                    name="round_off" label="Round off" allowNegative fractionDigits={2} disabled={!editable}
                                    currency={settings?.base_currency || 'USD'} locale={settings?.document_language || 'en-US'}
                                    value={roundOff} onChange={setRoundOff} placeholder="±0.00" hint="Positive or negative, e.g. -0.40"
                                />
                            </FieldGridItem>
                        </FieldGrid>
                    )}
                </FormSection>

                <FormSection title="Attachment">
                    <FileUpload
                        name="attachment"
                        label="Attach document (PDF, PNG, JPG up to 5MB)"
                        accept=".pdf,.png,.jpg,.jpeg"
                        maxSize={MAX_SIZE}
                        disabled={!editable}
                        value={file ? [file] : []}
                        onChange={(files) => {
                            const f = files[0];
                            if (!f) return setFile(null);
                            if (!ALLOWED_TYPES.includes(f.type)) return setServerError('Only PDF, PNG, and JPG files are allowed');
                            setServerError(null);
                            setFile(f);
                        }}
                        onReject={(r) => setServerError(r[0]?.reason === 'size' ? 'File size must be under 5MB' : 'Only PDF, PNG, and JPG files are allowed')}
                    />
                    {existingAttachment && !file && (
                        <Link href={existingAttachment} external>Current attachment</Link>
                    )}
                </FormSection>
            </Stack>
        </FormPageTemplate>
    );
};

export default VendorInvoiceFormPage;
