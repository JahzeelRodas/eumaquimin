export interface DashboardTrendPoint {
  key: string;
  label: string;
  total: number;
  count: number;
}

export interface DashboardPaymentMethod {
  method: 'CASH' | 'QR';
  label: string;
  total: number;
  count: number;
}

export interface DashboardOrderStatus {
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  label: string;
  count: number;
}

export interface DashboardTopSeller {
  id: string;
  code: string | null;
  name: string;
  total: number;
  count: number;
}

export interface DashboardTopCustomer {
  id: string | null;
  name: string;
  total: number;
  count: number;
}

export interface DashboardCustomerType {
  type: 'PERSON' | 'COMPANY';
  label: string;
  count: number;
}

export interface DashboardTopProduct {
  id: string;
  sku: string | null;
  name: string;
  productCode: string | null;
  productName: string | null;
  total: number;
  quantity: number;
  count: number;
}

export interface DashboardProductCategory {
  id: string;
  name: string;
  count: number;
}

export interface DashboardSummary {
  generatedAt: string;
  range: {
    months: number;
    from: string;
    to: string;
  };
  kpis: {
    totalSold: number;
    confirmedSales: number;
    averageTicket: number;
    totalPaid: number;
    pendingBalance: number;
    todayTotal: number;
    todaySales: number;
    activeCustomers: number;
    newCustomersThisMonth: number;
    activeSellers: number;
    activeProducts: number;
    totalVariants: number;
  };
  salesTrend: DashboardTrendPoint[];
  salesByPaymentMethod: DashboardPaymentMethod[];
  salesByStatus: DashboardOrderStatus[];
  sellers: {
    top: DashboardTopSeller[];
  };
  customers: {
    top: DashboardTopCustomer[];
    newTrend: DashboardTrendPoint[];
    byType: DashboardCustomerType[];
  };
  products: {
    top: DashboardTopProduct[];
    byCategory: DashboardProductCategory[];
  };
}
