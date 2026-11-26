import type { Metadata } from 'next';
import { AuditView } from '@/features/audit/audit-view';

export const metadata: Metadata = { title: 'Auditoría' };

export default function AuditPage(): React.JSX.Element {
  return <AuditView />;
}
