import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Drawer, FieldGrid, Select, TextField, Checkbox } from '@so360/design-system';
import { inventoryService } from '../../services/inventoryService';
import { productTypeService } from '../../services/productTypeService';
import { vendorService } from '../../services/vendorService';
import {
    buildSpecSections, toSpecsPayload, validateSpecValues, type SpecSection,
} from '../../utils/vendorSpecs';

export interface SuppliedItem {
    id: string;
    item_id: string;
    vendor_sku?: string | null;
    vendor_item_name?: string | null;
    lead_time_days?: number | null;
    moq?: number | null;
    last_price?: number | null;
    currency?: string | null;
    supplier_specs?: Record<string, any> | null;
    is_preferred?: boolean;
    items?: { id: string; name: string; sku?: string; product_type_id?: string | null } | null;
}

interface Props {
    vendorId: string;
    /** null = closed; a link = edit; {} = add. */
    link: SuppliedItem | 'new' | null;
    onClose: () => void;
    onSaved: () => void;
}

const errMsg = (e: any, fallback: string) => (e?.message ? String(e.message) : fallback);
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * Add / edit a supplied product. Attribute definitions come from the item's product type through
 * the same Inventory API the Item form uses; if they cannot be loaded the form shows an error with
 * Retry and never falls back to a hardcoded list.
 */
export const VendorProductDrawer: React.FC<Props> = ({ vendorId, link, onClose, onSaved }) => {
    const isOpen = link !== null;
    const editing = link && link !== 'new' ? link : null;
    const [items, setItems] = useState<Array<{ id: string; name: string; sku?: string; product_type_id?: string | null }>>([]);
    const [itemId, setItemId] = useState('');
    const [sections, setSections] = useState<SpecSection[]>([]);
    const [defsLoading, setDefsLoading] = useState(false);
    const [defsError, setDefsError] = useState<string | null>(null);
    const [values, setValues] = useState<Record<string, string>>({});
    const [base, setBase] = useState({ vendor_sku: '', vendor_item_name: '', lead_time_days: '', moq: '', last_price: '', is_preferred: false });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const selectedItem = useMemo(
        () => items.find(i => i.id === itemId) ?? (editing?.items ?? null),
        [items, itemId, editing],
    );
    const productTypeId = selectedItem?.product_type_id ?? null;

    // Reset when opened.
    useEffect(() => {
        if (!link) return;
        setErrors({});
        setSaveError(null);
        if (link === 'new') {
            setItemId('');
            setValues({});
            setBase({ vendor_sku: '', vendor_item_name: '', lead_time_days: '', moq: '', last_price: '', is_preferred: false });
        } else {
            setItemId(link.item_id);
            setValues(Object.fromEntries(Object.entries(link.supplier_specs ?? {}).map(([k, v]) => [k, str(v)])));
            setBase({
                vendor_sku: str(link.vendor_sku), vendor_item_name: str(link.vendor_item_name),
                lead_time_days: str(link.lead_time_days), moq: str(link.moq), last_price: str(link.last_price),
                is_preferred: !!link.is_preferred,
            });
        }
    }, [link]);

    // Pick-list of existing Inventory items (no second product master).
    useEffect(() => {
        if (link !== 'new') return;
        let live = true;
        (async () => {
            try {
                const res: any = await inventoryService.getItems({ limit: 200 });
                const rows = Array.isArray(res) ? res : (res?.data ?? res?.items ?? []);
                if (live) setItems(rows);
            } catch (e) {
                if (live) setSaveError(errMsg(e, 'Could not load Inventory items.'));
            }
        })();
        return () => { live = false; };
    }, [link]);

    const loadDefs = useCallback(async () => {
        if (!productTypeId) { setSections([]); setDefsError(null); return; }
        setDefsLoading(true);
        setDefsError(null);
        try {
            const [type, groups] = await Promise.all([
                productTypeService.getOne(productTypeId),
                productTypeService.getAttributeGroups(productTypeId),
            ]);
            setSections(buildSpecSections(type?.product_type_attributes ?? [], Array.isArray(groups) ? groups : []));
        } catch (e) {
            setSections([]);
            setDefsError(errMsg(e, 'Could not load the specification fields for this item.'));
        } finally {
            setDefsLoading(false);
        }
    }, [productTypeId]);

    useEffect(() => { if (isOpen) loadDefs(); }, [isOpen, loadDefs]);

    const save = async () => {
        const errs: Record<string, string> = {};
        if (!editing && !itemId) errs.item = 'Choose an Inventory item';
        if (defsError) errs.defs = 'Specification fields did not load. Retry before saving.';
        Object.assign(errs, validateSpecValues(sections, values));
        for (const k of ['lead_time_days', 'moq', 'last_price'] as const) {
            if (base[k] !== '' && !(Number(base[k]) >= 0)) errs[k] = 'Enter a number of 0 or more';
        }
        setErrors(errs);
        if (Object.keys(errs).length) return;
        setSaving(true);
        setSaveError(null);
        const num = (v: string) => (v === '' ? null : Number(v));
        const dto: Record<string, unknown> = {
            vendor_sku: base.vendor_sku || null,
            vendor_item_name: base.vendor_item_name || null,
            lead_time_days: num(base.lead_time_days),
            moq: num(base.moq),
            last_price: num(base.last_price),
            is_preferred: base.is_preferred,
            supplier_specs: toSpecsPayload(sections, values),
        };
        try {
            if (editing) await vendorService.updateSuppliedItem(vendorId, editing.id, dto);
            else await vendorService.addSuppliedItem(vendorId, { ...dto, item_id: itemId });
            onSaved();
        } catch (e) {
            setSaveError(errMsg(e, 'Could not save this product.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Drawer
            isOpen={isOpen}
            onClose={onClose}
            title={editing ? 'Edit supplied product' : 'Add supplied product'}
            subtitle="Supplier values never change the Inventory item itself."
            size="md"
            footer={
                <div className="flex justify-end gap-nb-2">
                    <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button onClick={save} disabled={saving || defsLoading} data-testid="vendor-product-save">{saving ? 'Saving…' : 'Save'}</Button>
                </div>
            }
        >
            <div className="flex flex-col gap-nb-3" data-testid="vendor-product-drawer">
                {saveError && <Alert variant="error">{saveError}</Alert>}
                {editing ? (
                    <div className="text-nb-sm" data-testid="vendor-product-item">{editing.items?.name ?? editing.item_id}{editing.items?.sku ? ` (${editing.items.sku})` : ''}</div>
                ) : (
                    <Select
                        label="Inventory item" name="item_id" required value={itemId}
                        error={errors.item}
                        options={[{ value: '', label: 'Select an item' }, ...items.map(i => ({ value: i.id, label: i.sku ? `${i.name} (${i.sku})` : i.name }))]}
                        onChange={(e: any) => { setItemId(e.target.value); setValues({}); }}
                    />
                )}
                <FieldGrid>
                    <TextField label="Supplier SKU" name="vendor_sku" value={base.vendor_sku}
                        onChange={(e: any) => setBase({ ...base, vendor_sku: e.target.value })} />
                    <TextField label="Supplier item name" name="vendor_item_name" value={base.vendor_item_name}
                        onChange={(e: any) => setBase({ ...base, vendor_item_name: e.target.value })} />
                    <TextField label="Last price" name="last_price" type="number" value={base.last_price} error={errors.last_price}
                        onChange={(e: any) => setBase({ ...base, last_price: e.target.value })} />
                    <TextField label="Lead time (days)" name="lead_time_days" type="number" value={base.lead_time_days} error={errors.lead_time_days}
                        onChange={(e: any) => setBase({ ...base, lead_time_days: e.target.value })} />
                    <TextField label="Minimum order quantity" name="moq" type="number" value={base.moq} error={errors.moq}
                        onChange={(e: any) => setBase({ ...base, moq: e.target.value })} />
                </FieldGrid>
                <Checkbox name="is_preferred" label="Preferred supplier for this item" checked={base.is_preferred}
                    onChange={(e: any) => setBase({ ...base, is_preferred: e.target.checked })} />

                {defsLoading && <p className="text-nb-sm text-fg-muted" data-testid="vendor-product-defs-loading">Loading specification fields…</p>}
                {defsError && (
                    <Alert variant="error" title="Specification fields did not load" data-testid="vendor-product-defs-error">
                        <div className="flex flex-col gap-nb-2">
                            <span>{defsError}</span>
                            <div><Button size="sm" variant="secondary" onClick={loadDefs} data-testid="vendor-product-defs-retry">Retry</Button></div>
                        </div>
                    </Alert>
                )}
                {errors.defs && <Alert variant="warning">{errors.defs}</Alert>}
                {sections.map(section => (
                    <section key={section.key} className="flex flex-col gap-nb-2" data-testid={`vendor-spec-section-${section.key}`}>
                        <h4 className="text-nb-sm font-medium">{section.label}</h4>
                        <FieldGrid>
                            {section.attributes.map(a => {
                                const label = a.unit ? `${a.label} (${a.unit})` : a.label;
                                const set = (v: string) => setValues(cur => ({ ...cur, [a.field_name]: v }));
                                if (a.field_type === 'select') {
                                    return (
                                        <Select key={a.id} label={label} name={a.field_name} required={a.is_required}
                                            value={values[a.field_name] ?? ''} error={errors[a.field_name]}
                                            options={[{ value: '', label: 'Select' }, ...(a.options ?? []).map((o: any) => ({ value: String(o?.value ?? o), label: String(o?.label ?? o?.value ?? o) }))]}
                                            onChange={(e: any) => set(e.target.value)} />
                                    );
                                }
                                return (
                                    <TextField key={a.id} label={label} name={a.field_name} required={a.is_required}
                                        type={a.field_type === 'number' ? 'number' : a.field_type === 'date' ? 'date' : 'text'}
                                        placeholder={a.placeholder} value={values[a.field_name] ?? ''} error={errors[a.field_name]}
                                        onChange={(e: any) => set(e.target.value)} />
                                );
                            })}
                        </FieldGrid>
                    </section>
                ))}
            </div>
        </Drawer>
    );
};
