import type { Metadata } from 'next';
import { SuppliersPage } from '@/features/suppliers/suppliers-page';

export const metadata: Metadata = { title: 'Proveedores' };

export default function SuppliersPageWrapper() {
  return <SuppliersPage />;
}