import type { Metadata } from 'next';
import { BranchesPage } from '@/features/branches/branches-page';

export const metadata: Metadata = { title: 'Sucursales' };

export default function BranchesPageWrapper() {
  return <BranchesPage />;
}