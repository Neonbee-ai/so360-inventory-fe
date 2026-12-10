import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShellBridge } from '@so360/shell-context';
import { Alert, Button, FieldGrid, FieldGridItem, FormPageTemplate, FormSection, Select, Stack } from '@so360/design-system';
import { errorMessage, loadWarehouses, type WarehouseRef } from '../../services/clientAsnService';
import { handlingUnitService, type HuType } from '../../services/handlingUnitService';
import { OwnerSelect } from '../../components/owner/OwnerSelect';
import { isClientOwnedStockEnabled, ownerBody } from '../../utils/clientOwnedStock';
import { HU_TYPE_OPTIONS } from './handlingUnitStatus';

const HandlingUnitFormPage = () => {
    const navigate = useNavigate();
    const ownerEnabled = isClientOwnedStockEnabled(useShellBridge());
    const trail = [{ label: 'Handling units', to: '/handling-units', onClick: () => navigate('/handling-units') }];
    const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
    const [huType, setHuType] = useState<HuType>('pallet');
    const [warehouseId, setWarehouseId] = useState('');
    const [owner, setOwner] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        loadWarehouses()
            .then((list) => { if (alive) setWarehouses(list); })
            .catch((e: unknown) => { if (alive) setError(errorMessage(e, 'Failed to load warehouses')); });
        return () => { alive = false; };
    }, []);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        setError(null);
        try {
            const created = await handlingUnitService.create({
                hu_type: huType,
                warehouse_id: warehouseId,
                ...(ownerEnabled ? ownerBody(owner) : {}),
            });
            navigate(`/handling-units/${created.id}`);
        } catch (err: unknown) {
            setError(errorMessage(err, 'Could not create the handling unit'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <FormPageTemplate
            title="New handling unit"
            description="A scannable code is generated when you save. Add contents on the next screen."
            trail={trail}
            onCancel={() => navigate('/handling-units')}
            primaryAction={<Button type="submit" form="handling-unit-form" loading={submitting} disabled={submitting || !warehouseId}>Create handling unit</Button>}
        >
            <form id="handling-unit-form" onSubmit={submit}>
                <Stack gap="region">
                    <FormSection title="Unit">
                        <FieldGrid columns={2}>
                            <FieldGridItem>
                                <Select label="Type" name="hu_type" value={huType} options={HU_TYPE_OPTIONS} onValueChange={(v) => setHuType(v as HuType)} />
                            </FieldGridItem>
                            <FieldGridItem>
                                <Select label="Warehouse" name="warehouse" value={warehouseId}
                                    options={[{ value: '', label: 'Select...' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                                    onValueChange={setWarehouseId} />
                            </FieldGridItem>
                            {ownerEnabled && (
                                <FieldGridItem>
                                    <OwnerSelect name="owner" label="Stock owner" hint="Every content line carries this owner." value={owner} onChange={setOwner} />
                                </FieldGridItem>
                            )}
                        </FieldGrid>
                    </FormSection>
                    {error && <Alert variant="error">{error}</Alert>}
                </Stack>
            </form>
        </FormPageTemplate>
    );
};

export default HandlingUnitFormPage;
