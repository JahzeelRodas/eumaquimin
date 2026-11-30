import type { Metadata } from 'next';
import { WarehousesPage } from '@/features/warehouses/warehouses-page';

export const metadata: Metadata = { title: 'Almacenes' };

export default function WarehousesPageWrapper() {
  return <WarehousesPage />;
}