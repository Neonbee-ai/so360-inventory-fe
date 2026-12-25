import React from 'react';
import { Select, TextField, FieldGrid, Checkbox, RadioGroup, MultiSelect } from '@so360/design-system';
import { useShellBridge } from '@so360/shell-context';
import FormSection from '../components/FormSection';

export const ECOMMERCE_CONTROLS_FLAG = 'submodule:inventory:ecommerce_controls';
export const SELL_ONLINE_CHANNELS_FLAG = 'action:inventory:sell_online_channels';
/** Same flag and limit as the Delivery instruction field on Daily Store's product edit (Pulse f627085a). */
export const DELIVERY_INSTRUCTION_FLAG = 'submodule:dailystore:product_delivery_instruction';
export const DELIVERY_INSTRUCTION_MAX = 200;
/** Online channels an item can be sold on (pos ignores the Sell online switch, so it is not offered). */
export const SELL_ONLINE_CHANNELS = ['web', 'mobile', 'whatsapp', 'facebook', 'instagram', 'neura'] as const;
const CHANNEL_LABELS: Record<string, string> = {
    web: 'Web', mobile: 'Mobile', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', neura: 'Neura',
};
export const DEAL_LINE_TASKS_FLAG = 'submodule:projects:deal_line_tasks';

export type TaskMode = 'per_line' | 'per_unit';

interface Warehouse {
    id: string;
    name: string;
}

interface StockTrackingTabProps {
    min_stock_threshold: string;
    reorder_level: string;
    is_batch_tracked: boolean;
    is_serial_tracked: boolean;
    is_active: boolean;
    updateField: (field: string, value: any) => void;
    default_warehouse_id?: string;
    warehouses?: Warehouse[];
    is_online_visible?: boolean;
    /** Channels the item is hidden from (items.ecommerce.hidden_on_channels). */
    hidden_on_channels?: string[];
    available_on_ecommerce?: boolean;
    show_stock?: boolean;
    /** Per-product delivery line (items.ecommerce.display.delivery_instruction). Left out = field hidden (item edit: it is edited in Daily Store). */
    delivery_instruction?: string;
    task_mode?: TaskMode;
}

const StockTrackingTab: React.FC<StockTrackingTabProps> = ({
    min_stock_threshold, reorder_level, is_batch_tracked, is_serial_tracked, is_active,
    updateField, default_warehouse_id, warehouses, is_online_visible, hidden_on_channels = [],
    available_on_ecommerce = true, show_stock = true, delivery_instruction, task_mode = 'per_line',
}) => {
    const shell: any = useShellBridge();
    let ecommerceControls = false;
    try { ecommerceControls = shell?.isFeatureEnabled?.(ECOMMERCE_CONTROLS_FLAG) === true; } catch { ecommerceControls = false; }
    let sellOnChannels = false;
    try { sellOnChannels = shell?.isFeatureEnabled?.(SELL_ONLINE_CHANNELS_FLAG) === true; } catch { sellOnChannels = false; }
    let deliveryInstruction = false;
    try { deliveryInstruction = shell?.isFeatureEnabled?.(DELIVERY_INSTRUCTION_FLAG) === true; } catch { deliveryInstruction = false; }
    let dealLineTasks = false;
    try { dealLineTasks = shell?.isFeatureEnabled?.(DEAL_LINE_TASKS_FLAG) === true; } catch { dealLineTasks = false; }
    return (
        <div className="space-y-nb-6">
            <FormSection title="Stock Thresholds" description="Set alerts and automatic reorder levels">
                <FieldGrid columns={2}>
                    <TextField
                        label="Min Stock Threshold"
                        name="min_stock_threshold"
                        type="number"
                        min="0"
                        value={min_stock_threshold}
                        onChange={e => updateField('min_stock_threshold', e.target.value)}
                        placeholder="0"
                        hint="Alert when stock drops below this level"
                    />
                    <TextField
                        label="Reorder Level"
                        name="reorder_level"
                        type="number"
                        min="0"
                        value={reorder_level}
                        onChange={e => updateField('reorder_level', e.target.value)}
                        placeholder="0"
                        hint="Trigger reorder when stock reaches this level"
                    />
                </FieldGrid>
            </FormSection>

            <FormSection title="Tracking Options">
                <div className="flex flex-col gap-nb-3 p-nb-4 bg-surface-raised border border-line rounded-nb-md">
                    <Checkbox name="is_batch_tracked" label="Batch Tracked" description="Track items by batch/lot numbers for expiry and recalls" checked={is_batch_tracked} onChange={e => updateField('is_batch_tracked', e.target.checked)} />
                    <Checkbox name="is_serial_tracked" label="Serial Tracked" description="Track each individual item by unique serial number" checked={is_serial_tracked} onChange={e => updateField('is_serial_tracked', e.target.checked)} />
                </div>
            </FormSection>

            {dealLineTasks && (
                <FormSection title="Project tasks" description="One task per line creates a single task for the whole quantity. One task per unit creates a task for each unit (up to 50; larger quantities fall back to one task per line).">
                    <RadioGroup
                        name="task_mode"
                        label="Project tasks"
                        orientation="horizontal"
                        value={task_mode}
                        options={[
                            { value: 'per_line', label: 'One task per line' },
                            { value: 'per_unit', label: 'One task per unit' },
                        ]}
                        onChange={v => updateField('task_mode', v)}
                    />
                </FormSection>
            )}

            {/* Default Warehouse */}
            {warehouses && warehouses.length > 0 && (
                <FormSection title="Default Warehouse" description="Assign the primary warehouse for this item">
                    <Select
                        label="Default Warehouse"
                        name="default_warehouse_id"
                        value={default_warehouse_id || ''}
                        onChange={(e: any) => updateField('default_warehouse_id', e.target.value)}
                        placeholder="Auto-assign (first active warehouse)"
                        options={[{ value: '', label: 'Auto-assign (first active warehouse)' }, ...warehouses.map(w => ({ value: w.id, label: w.name }))]}
                    />
                </FormSection>
            )}

            <FormSection title="Status & Visibility">
                <div className="flex flex-col gap-nb-3 p-nb-4 bg-surface-raised border border-line rounded-nb-md">
                    <Checkbox name="is_active" label="Active" description="Inactive items are hidden from selection lists and ordering" checked={is_active} onChange={e => updateField('is_active', e.target.checked)} />
                    <Checkbox name="is_online_visible" label="Sell online" description="Show this item in your online store and other online channels. Needs Active." checked={is_online_visible || false} onChange={e => updateField('is_online_visible', e.target.checked)} />
                    {ecommerceControls && (
                        <>
                    <Checkbox name="available_on_ecommerce" label="Available on Ecommerce" description="Turn off to hide this product from the storefront without deactivating it" checked={available_on_ecommerce} onChange={e => updateField('available_on_ecommerce', e.target.checked)} />
                    <Checkbox name="show_stock" label="Show Stock" description="Show the available quantity to storefront customers" checked={show_stock} onChange={e => updateField('show_stock', e.target.checked)} />
                        </>
                    )}
                </div>
            </FormSection>

            {deliveryInstruction && is_online_visible && delivery_instruction !== undefined && (
                <FormSection title="Delivery" description="What shoppers see about delivery on the product page">
                    <TextField
                        label="Delivery instruction"
                        name="delivery_instruction"
                        type="text"
                        value={delivery_instruction}
                        onChange={e => updateField('delivery_instruction', e.target.value)}
                        maxLength={DELIVERY_INSTRUCTION_MAX}
                        placeholder="Expected delivery: 30 days"
                        hint={`Shown in the delivery line on the product page. Leave blank to use the store's default message. (${delivery_instruction.length}/${DELIVERY_INSTRUCTION_MAX})`}
                    />
                </FormSection>
            )}
            {sellOnChannels && is_online_visible && (
                <FormSection title="Online channels" description="Pick the online channels this item is sold on">
                    <MultiSelect
                        name="sell_on_channels"
                        label="Sell on channels"
                        options={SELL_ONLINE_CHANNELS.map(c => ({ value: c, label: CHANNEL_LABELS[c] }))}
                        value={SELL_ONLINE_CHANNELS.filter(c => !hidden_on_channels.includes(c))}
                        onChange={(selected: string[]) => updateField('hidden_on_channels', SELL_ONLINE_CHANNELS.filter(c => !selected.includes(c)))}
                    />
                </FormSection>
            )}
        </div>
    );
};

export default StockTrackingTab;
