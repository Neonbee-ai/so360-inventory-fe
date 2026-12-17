import { useEffect, useState } from 'react';
import { inventoryService } from '../../services/inventoryService';

export interface WarehouseOption { id: string; name: string }

type WarehouseList = WarehouseOption[] | { data?: WarehouseOption[]; warehouses?: WarehouseOption[] };

/** Warehouses of the org, for names on count rows and the New count form. */
export function useWarehouses(): { warehouses: WarehouseOption[]; names: Record<string, string> } {
    const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
    useEffect(() => {
        let alive = true;
        inventoryService.getLocations()
            .then((res: WarehouseList) => { if (alive) setWarehouses(Array.isArray(res) ? res : (res?.data || res?.warehouses || [])); })
            .catch(() => { if (alive) setWarehouses([]); });
        return () => { alive = false; };
    }, []);
    return { warehouses, names: Object.fromEntries(warehouses.map((w) => [w.id, w.name])) };
}
