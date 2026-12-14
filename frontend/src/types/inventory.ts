export interface InventoryWarehouse {
  id: string;
  code: string;
  name: string;
  branchId: string | null;
  branch?: { id: string; code: string; name: string } | null;
}

export interface InventoryVariant {
  id: string;
  sku: string;
  name: string;
  product: { id: string; code: string; name: string };
  unitOfMeasure?: { id: string; code: string; name: string; symbol: string } | null;
}

export interface InventoryStock {
  id: string;
  warehouse: InventoryWarehouse;
  variant: InventoryVariant;
  quantity: string;
  reservedQuantity: string;
  available: string;
  minStockLevel: string | null;
  maxStockLevel: string | null;
  updatedAt: string;
}

export interface PaginatedInventoryStock {
  data: InventoryStock[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface LowStockSummary {
  threshold: number;
  count: number;
  items: InventoryStock[];
}
