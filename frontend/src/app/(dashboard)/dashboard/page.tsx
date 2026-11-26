import type { Metadata } from 'next';
import { DashboardOverview } from '@/features/dashboard/dashboard-overview';

export const metadata: Metadata = { title: 'Panel' };

export default function DashboardPage(): React.JSX.Element {
  return <DashboardOverview />;
}
