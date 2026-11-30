import type { Metadata } from 'next';
import { SalesPage } from '@/features/sales-orders/sales-page';

export const metadata: Metadata = { title: 'Ventas' };

export default function SalesPageWrapper() {
  return <SalesPage />;
}
