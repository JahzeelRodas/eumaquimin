import type { Metadata } from 'next';
import { InventoryPage } from '@/features/inventory/inventory-page';

export const metadata: Metadata = { title: 'Inventario' };

export default function InventoryPageWrapper() {
  return <InventoryPage />;
}
