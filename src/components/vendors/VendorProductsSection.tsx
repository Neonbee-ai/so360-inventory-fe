import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, ConfirmDialog, DataTable, EmptyState } from '@so360/design-system';
import { useShellBridge } from '@so360/shell-context';
import { vendorService } from '../../services/vendorService';
import { productTypeService } from '../../services/productTypeService';
import { useAuth } from '../../hooks/useAuth';
import { useInventoryFormatters } from '../../utils/formatters';
import { buildSpecSections, dimensionSummary, isVendorProductsEnabled } from '../../utils/vendorSpecs';
import { VendorProductDrawer, type SuppliedItem } from './VendorProductDrawer';

const errMsg = (e: any, fallback: string) => (e?.message ? String(e.message) : fallback);

/**
 * "Products supplied" card on the vendor profile (Pulse 66ad4e77). Gated by
 * submodule:inventory:vendor_products; read needs suppliers.read, changes need suppliers.update.
 */
export const VendorProductsSection: React.FC<{ vendorId: string }> = ({ vendorId }) => {
    const shell = useShellBridge();
    const { can } = useAuth();
    const formatters = useInventoryFormatters();
    const enabled = isVendorProductsEnabled(shell);
    const canRead = can('suppliers.read');
    const canManage = can('suppliers.update');

    const [rows, setRows] = useState<SuppliedItem[]>([]);
    const [dims, setDims] = useState<Record<string, string | null>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [drawer, setDrawer] = useState<SuppliedItem | 'new' | null>(null);
    const [removing, setRemoving] = useState<SuppliedItem | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await vendorService.listSuppliedItems(vendorId);
            const list: SuppliedItem[] = Array.isArray(data) ? data : [];
            setRows(list);
            // L x B x W summary per product type, from the shared definitions (best effort: a failure leaves the cell blank).
            const types = [...new Set(list.map(r => r.items?.product_type_id).filter(Boolean) as string[])];
            const summaries: Record<string, ReturnType<typeof buildSpecSections>> = {};
            await Promise.all(types.map(async t => {
                try {
                    const [type, groups] = await Promise.all([productTypeService.getOne(t), productTypeService.getAttributeGroups(t)]);
                    summaries[t] = buildSpecSections(type?.product_type_attributes ?? [], Array.isArray(groups) ? groups : []);
                } catch { /* leave blank */ }
            }));
            setDims(Object.fromEntries(list.map(r => [r.id, summaries[r.items?.product_type_id ?? ''] ? dimensionSummary(summaries[r.items!.product_type_id!], r.supplier_specs) : null])));
        } catch (e) {
            setError(errMsg(e, 'Could not load supplied products.'));
        } finally {
            setLoading(false);
        }
    }, [vendorId]);

    useEffect(() => { if (enabled && canRead && vendorId) load(); }, [enabled, canRead, vendorId, load]);

    const columns = useMemo(() => [
        { key: 'item', header: 'Item', render: (r: SuppliedItem) => (
            <div className="flex flex-col"><span className="font-medium">{r.items?.name ?? r.item_id}</span>
                <span className="text-nb-sm text-fg-muted">{r.items?.sku ?? ''}</span></div>) },
        { key: 'sku', header: 'Supplier SKU', render: (r: SuppliedItem) => r.vendor_sku || '—' },
        { key: 'price', header: 'Price', align: 'right' as const, render: (r: SuppliedItem) => r.last_price != null ? formatters.formatCurrency(r.last_price) : '—' },
        { key: 'lead', header: 'Lead time', render: (r: SuppliedItem) => r.lead_time_days != null ? `${r.lead_time_days} days` : '—' },
        { key: 'moq', header: 'MOQ', render: (r: SuppliedItem) => r.moq != null ? String(r.moq) : '—' },
        { key: 'dims', header: 'L × B × W', render: (r: SuppliedItem) => <span data-testid={`vendor-product-dims-${r.id}`}>{dims[r.id] ?? '—'}</span> },
        { key: 'actions', header: '', render: (r: SuppliedItem) => canManage ? (
            <div className="flex justify-end gap-nb-1">
                <Button size="sm" variant="secondary" data-testid={`vendor-product-edit-${r.id}`} onClick={() => setDrawer(r)}>Edit</Button>
                <Button size="sm" variant="danger" data-testid={`vendor-product-remove-${r.id}`} onClick={() => setRemoving(r)}>Remove</Button>
            </div>) : null },
    ], [dims, canManage, formatters]);

    if (!enabled || !canRead) return null;

    return (
        <Card
            title="Products supplied"
            data-testid="vendor-products-section"
            actions={canManage ? <Button size="sm" onClick={() => setDrawer('new')} data-testid="vendor-product-add">Add product</Button> : undefined}
        >
            <div className="flex flex-col gap-nb-3">
                {error && (
                    <Alert variant="error" data-testid="vendor-products-error">
                        {error} <Button size="sm" variant="secondary" onClick={load}>Retry</Button>
                    </Alert>
                )}
                <DataTable
                    data-testid="vendor-products-table"
                    rowKey={(r: SuppliedItem) => r.id}
                    rows={rows}
                    loading={loading}
                    columns={columns}
                    emptyState={<EmptyState title="No products linked yet"
                        description="Link the Inventory items this vendor supplies, with their SKU, price, lead time and specifications."
                        action={canManage ? { label: 'Add product', onClick: () => setDrawer('new') } : undefined} />}
                />
            </div>
            <VendorProductDrawer
                vendorId={vendorId}
                link={drawer}
                onClose={() => setDrawer(null)}
                onSaved={() => { setDrawer(null); load(); }}
            />
            <ConfirmDialog
                open={!!removing}
                title="Remove supplied product?"
                message={`${removing?.items?.name ?? 'This item'} will no longer be listed for this vendor. The Inventory item is not changed.`}
                intent="danger"
                confirmLabel="Remove"
                onCancel={() => setRemoving(null)}
                onConfirm={async () => {
                    const r = removing; setRemoving(null);
                    if (!r) return;
                    try { await vendorService.removeSuppliedItem(vendorId, r.id); await load(); }
                    catch (e) { setError(errMsg(e, 'Could not remove this product.')); }
                }}
            />
        </Card>
    );
};
