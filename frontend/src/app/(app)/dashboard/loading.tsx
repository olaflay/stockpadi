import { Skeleton } from "@/components/ui/Skeleton";

export default function DashboardLoading() {
  return (
    <div data-dashboard-canvas="" className="financial-surfaces pb-6 sm:pb-8">
      <div data-dashboard-split="" className="dashboard-layout-grid">
        <div className="dashboard-main-pane flex flex-col gap-3">
          {/* Hero Sales Card Placeholder */}
          <div className="rounded-[var(--radius-focus-block)] p-4 sm:p-5 flex flex-col justify-between h-36 sm:h-40 bg-dashboard-card shadow-elevation-1">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-7 w-24 rounded-full" />
            </div>
            <Skeleton className="h-9 w-44 rounded-lg my-1" />
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-32 rounded" />
            </div>
          </div>

          {/* 2x2 KPI Grid Placeholder */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 sm:h-32 rounded-[var(--radius-card)] p-3 bg-dashboard-card shadow-elevation-1 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3.5 w-16 rounded" />
                </div>
                <Skeleton className="h-6 w-24 rounded-md" />
                <Skeleton className="h-3 w-14 rounded" />
              </div>
            ))}
          </div>
        </div>

        <aside aria-hidden className="dashboard-side-pane flex flex-col gap-3">
          <div className="grid grid-cols-4 xl:grid-cols-2 gap-1.5 rounded-[calc(var(--radius-action)+0.25rem)] bg-dashboard-card p-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 sm:h-18 rounded-[var(--radius-action)]" />
            ))}
          </div>
          <Skeleton className="h-20 w-full rounded-2xl" />
        </aside>
      </div>
    </div>
  );
}
