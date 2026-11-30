import type { Metadata } from 'next';
import { ConfigurationPage } from '@/features/configuration/configuration-page';

export const metadata: Metadata = { title: 'Configuración' };

export default function ConfigurationPageWrapper() {
  return <ConfigurationPage />;
}