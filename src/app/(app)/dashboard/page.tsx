import { Suspense } from 'react';
import { DashboardView } from '@/components/DashboardView';

export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="px-6 py-10">
          <div className="skeleton h-7 w-40 rounded-lg" />
          <div className="mt-6 columns-2 gap-3.5 sm:columns-3 xl:columns-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="skeleton mb-3.5 h-44 break-inside-avoid rounded-xl" />
            ))}
          </div>
        </div>
      }
    >
      <DashboardView />
    </Suspense>
  );
}
