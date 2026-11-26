import type { Metadata } from 'next';
import { SessionsView } from '@/features/auth/sessions-view';

export const metadata: Metadata = { title: 'Sesiones' };

export default function SessionsPage(): React.JSX.Element {
  return <SessionsView />;
}
