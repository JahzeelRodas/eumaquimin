export type PartnerStatus = 'ACTIVE' | 'INACTIVE';

export interface PartnerPurchaseSummary {
  linesCount: number;
  productCount: number;
  quantity: number;
  totalInvested: number | string;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
}

export interface Partner {
  id: string;
  fullName: string;
  documentType: string | null;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  joinedAt: string | null;
  committedCapital: number | string;
  status: PartnerStatus;
  notes: string | null;
  currentParticipationPct: number | string | null;
  purchaseSummary: PartnerPurchaseSummary;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerList {
  data: Partner[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface PartnerGlobalSummary {
  totalPartners: number;
  activePartners: number;
  totalCommittedCapital: number | string;
  totalInvested: number | string;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
}

export interface PurchaseCatalogReference {
  id: string;
  code: string;
  name: string;
  symbol?: string | null;
}

export interface PurchaseSupplierReference {
  id: string;
  legalName: string;
  taxId?: string | null;
}

export interface PartnerProductPurchase {
  id: string;
  partnerId: string;
  productId: string;
  variantId: string | null;
  supplierId: string | null;
  quantity: number;
  unitCost: number | string;
  totalCost: number | string;
  expectedSalePrice: number | string | null;
  estimatedRevenue: number | string;
  estimatedProfit: number | string;
  purchaseDate: string;
  reference: string | null;
  notes: string | null;
  product: {
    id: string;
    code: string;
    name: string;
    salePrice: string | null;
    unitOfMeasure?: PurchaseCatalogReference | null;
  };
  variant: {
    id: string;
    sku: string;
    name: string;
    salePrice: string | null;
    unitOfMeasure?: PurchaseCatalogReference | null;
  } | null;
  supplier: PurchaseSupplierReference | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerProductPurchaseList {
  data: PartnerProductPurchase[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  summary: PartnerPurchaseSummary;
}

export interface PartnerPurchaseProductVariant {
  id: string;
  sku: string;
  name: string;
  purchasePrice?: string | null;
  salePrice?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface PartnerPurchaseProduct {
  id: string;
  code: string;
  name: string;
  purchasePrice?: string | null;
  salePrice?: string | null;
  supplierId?: string | null;
  supplier?: PurchaseSupplierReference | null;
  unitOfMeasure?: PurchaseCatalogReference | null;
  variants?: PartnerPurchaseProductVariant[];
  isActive: boolean;
}

export interface SupplierOption {
  id: string;
  legalName: string;
  taxId?: string | null;
  status: string;
}

export interface PurchaseForm {
  productId: string;
  variantId: string;
  supplierId: string;
  quantity: string;
  unitCost: string;
  expectedSalePrice: string;
  purchaseDate: string;
  reference: string;
  notes: string;
}
