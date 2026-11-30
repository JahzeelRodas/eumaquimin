import type { Metadata } from 'next';
import { SellersPage } from '@/features/sellers/sellers-page';

export const metadata: Metadata = { title: 'Vendedores' };

export default function SellersPageWrapper() {
  return <SellersPage />;
}