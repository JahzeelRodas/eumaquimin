export type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';

export interface SalesOrderBranch {
  id: string;
  code: string;
  name: string;
}

export interface SalesOrderSellerUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface PaymentQrAccount {
  id: string;
  code: string;
  label: string;
  holderName: string;
  bankName?: string | null;
  accountNumber?: string | null;
  phone?: string | null;
  qrImageUrl?: string | null;
  qrPayload?: string | null;
  isActive: boolean;
  sortOrder?: number;
  totalAmount?: number;
  paymentsCount?: number;
  assignedSellersCount?: number;
}

export interface SalesOrderSeller {
  id: string;
  code: string;
  isActive?: boolean;
  assignedQrAccountId?: string | null;
  assignedQrAccount?: PaymentQrAccount | null;
  user: SalesOrderSellerUser;
  branches?: Array<{
    branchId: string;
    branch: SalesOrderBranch;
  }>;
}

export interface SalesOrderPaymentRecord {
  id: string;
  paymentMethod: 'CASH' | 'QR';
  amount: string | number;
  amountReceived?: string | number;
  changeReturned?: string | number;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
  qrAccountId?: string | null;
  qrAccount?: Pick<PaymentQrAccount, 'id' | 'code' | 'label' | 'holderName' | 'bankName'> | null;
  receivedBy?: { id: string; firstName: string; lastName: string } | null;
}

export interface SalesOrderCustomer {
  id: string;
  legalName: string;
  tradeName?: string | null;
  taxId?: string | null;
  status?: string;
}

export interface SalesOrderWarehouse {
  id: string;
  code: string;
  name: string;
  branchId: string | null;
  branch?: SalesOrderBranch | null;
}

export interface SalesOrderVariant {
  id: string;
  sku: string;
  name: string;
  attributes?: Record<string, unknown> | null;
  salePrice?: string | null;
  minSalePrice?: string | null;
  product: { id: string; code: string; name: string };
  unitOfMeasure?: { id: string } | null;
}

export interface SalesOrderItem {
  id: string;
  variantId: string;
  quantity: string;
  unitPrice: string;
  discountPct: string;
  discountAmount: string;
  total: string;
  variant: SalesOrderVariant;
  movement?: {
    id: string;
    code: string;
    type: string;
    status: string;
    confirmedAt: string | null;
  } | null;
}

export interface SalesOrderMovement {
  id: string;
  code: string;
  type: string;
  status: string;
  variantId: string;
  quantity: string;
  confirmedAt: string | null;
}

export interface SalesOrder {
  id: string;
  code: string;
  status: SalesOrderStatus;
  orderDate: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  subtotal: string;
  tax: string;
  total: string;
  notes: string | null;
  cancellationReason: string | null;
  customer: SalesOrderCustomer | null;
  seller: SalesOrderSeller;
  warehouse: SalesOrderWarehouse;
  items: SalesOrderItem[];
  movements?: SalesOrderMovement[];
}

export interface SalesOrderContext {
  seller: {
    id: string;
    code: string;
    branches: SalesOrderBranch[];
    assignedQrAccountId?: string | null;
    assignedQrAccount?: PaymentQrAccount | null;
  } | null;
  qrAccounts?: PaymentQrAccount[];
  warehouses: Array<{
    id: string;
    code: string;
    name: string;
    branch: SalesOrderBranch;
  }>;
  stats: {
    confirmedSales: number;
    totalSold: string;
    todaySales: number;
    todayTotal: string;
  };
}

export interface PaginatedSalesOrders {
  data: SalesOrder[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
