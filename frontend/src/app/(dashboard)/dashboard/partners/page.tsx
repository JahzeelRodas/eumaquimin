import type { Metadata } from 'next';
import { PartnersPage } from '@/features/partners/partners-page';

export const metadata: Metadata = { title: 'Socios' };

export default function PartnersPageWrapper() {
  return <PartnersPage />;
}
