import { TableSkeleton } from '@/components/shared/loading-state';
import { Skeleton } from '@/components/ui/skeleton';

export default function SessionsLoading(): React.JSX.Element {
  return (
    <div className="space-y-6">
      <Skeleton className="h-20 w-full" />
      <TableSkeleton rows={4} />
    </div>
  );
}
