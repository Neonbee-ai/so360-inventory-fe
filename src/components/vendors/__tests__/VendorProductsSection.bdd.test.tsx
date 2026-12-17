import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const mockList = vi.fn();
const mockAdd = vi.fn();
vi.mock('../../../services/vendorService', () => ({
    vendorService: {
        listSuppliedItems: (...a: any[]) => mockList(...a),
        addSuppliedItem: (...a: any[]) => mockAdd(...a),
        updateSuppliedItem: vi.fn(),
        removeSuppliedItem: vi.fn(),
    },
}));
const mockGetItems = vi.fn();
vi.mock('../../../services/inventoryService', () => ({ inventoryService: { getItems: (...a: any[]) => mockGetItems(...a) } }));
const mockGetOne = vi.fn();
const mockGroups = vi.fn();
vi.mock('../../../services/productTypeService', () => ({
    productTypeService: { getOne: (...a: any[]) => mockGetOne(...a), getAttributeGroups: (...a: any[]) => mockGroups(...a) },
}));
const mockCan = vi.hoisted(() => vi.fn((_p: string) => true));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ can: mockCan }) }));
const mockFlag = vi.hoisted(() => vi.fn((_k: string) => true));
vi.mock('@so360/shell-context', () => ({ useShellBridge: () => ({ isFeatureEnabled: mockFlag }) }));
vi.mock('../../../utils/formatters', () => ({ useInventoryFormatters: () => ({ formatCurrency: (n: number) => `C${n}` }) }));

import { VendorProductsSection } from '../VendorProductsSection';

const link = { id: 'l1', item_id: 'i1', vendor_sku: 'S-1', last_price: 10, lead_time_days: 5, moq: 2,
    supplier_specs: { length: 120, breadth: 60, width: 75 }, items: { id: 'i1', name: 'Desk', sku: 'D1', product_type_id: 't1' } };
const defs = { product_type_attributes: [
    { id: 'a1', field_name: 'breadth', label: 'Breadth', field_type: 'number', sort_order: 1, group_id: 'g', unit: 'mm', is_required: false },
    { id: 'a2', field_name: 'length', label: 'Length', field_type: 'number', sort_order: 2, group_id: 'g', unit: 'mm', is_required: false },
    { id: 'a3', field_name: 'width', label: 'Width', field_type: 'number', sort_order: 3, group_id: 'g', unit: 'mm', is_required: false },
] };

beforeEach(() => {
    vi.clearAllMocks();
    mockCan.mockImplementation(() => true);
    mockFlag.mockImplementation(() => true);
    mockList.mockResolvedValue([link]);
    mockGetItems.mockResolvedValue({ data: [link.items] });
    mockGetOne.mockResolvedValue(defs);
    mockGroups.mockResolvedValue([{ id: 'g', label: 'Dimensions', sort_order: 1, placements: {} }]);
});

describe('VendorProductsSection', () => {
    it('Given the flag is off / When rendered / Then nothing shows and no API call is made', () => {
        mockFlag.mockImplementation(() => false);
        const { container } = render(<VendorProductsSection vendorId="v1" />);
        expect(container).toBeEmptyDOMElement();
        expect(mockList).not.toHaveBeenCalled();
        expect(mockFlag).toHaveBeenCalledWith('submodule:inventory:vendor_products');
    });

    it('Given a supplied item / When listed / Then the L x B x W summary is in canonical order', async () => {
        render(<VendorProductsSection vendorId="v1" />);
        await waitFor(() => expect(screen.getByTestId('vendor-product-dims-l1').textContent).toBe('120 × 60 × 75 mm'));
    });

    it('Given definitions fail to load / When the drawer opens / Then an error with Retry shows, no fields are invented, and Retry recovers', async () => {
        mockGetOne.mockRejectedValueOnce(new Error('boom')).mockRejectedValueOnce(new Error('boom'));
        render(<VendorProductsSection vendorId="v1" />);
        await screen.findByTestId('vendor-product-edit-l1');
        fireEvent.click(screen.getByTestId('vendor-product-edit-l1'));
        const err = await screen.findByTestId('vendor-product-defs-error');
        expect(err.textContent).toContain('boom');
        expect(document.querySelector('[name="length"]')).toBeNull();
        mockGetOne.mockResolvedValue(defs);
        fireEvent.click(screen.getByTestId('vendor-product-defs-retry'));
        await waitFor(() => expect(document.querySelector('[name="length"]')).not.toBeNull());
        expect(screen.queryByTestId('vendor-product-defs-error')).toBeNull();
        const names = [...document.querySelectorAll('[data-testid="vendor-spec-section-g"] input')].map(i => i.getAttribute('name'));
        expect(names).toEqual(['length', 'breadth', 'width']);
    });

    it('Given the user cannot update suppliers / When rendered / Then there is no Add or Edit', async () => {
        mockCan.mockImplementation((p: string) => p === 'suppliers.read');
        render(<VendorProductsSection vendorId="v1" />);
        await screen.findByTestId('vendor-products-table');
        expect(screen.queryByTestId('vendor-product-add')).toBeNull();
        expect(screen.queryByTestId('vendor-product-edit-l1')).toBeNull();
    });
});
