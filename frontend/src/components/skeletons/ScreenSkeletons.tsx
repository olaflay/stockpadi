import { Skeleton } from "@/components/ui/Skeleton";

function SkeletonSectionHeader({
  titleWidth = "w-24",
  actionWidth,
}: {
  titleWidth?: string;
  actionWidth?: string;
}) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <Skeleton className={`h-4 rounded-md ${titleWidth}`} />
      {actionWidth && <Skeleton tone="muted" className={`h-3 rounded-md ${actionWidth}`} />}
    </div>
  );
}

function SkeletonListRow({
  leading = "icon",
  titleWidth = "w-36",
  subtitleWidth = "w-24",
  trailingWidth,
  cardClassName = "bg-surface-container-low",
}: {
  leading?: "icon" | "avatar" | "thumb" | "none";
  titleWidth?: string;
  subtitleWidth?: string;
  trailingWidth?: string;
  cardClassName?: string;
}) {
  const leadingClass =
    leading === "avatar"
      ? "h-10 w-10 rounded-full"
      : leading === "thumb"
        ? "h-11 w-11 rounded-xl"
        : "h-10 w-10 rounded-xl";

  return (
    <div
      className={`flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 rounded-2xl px-4 py-3 ${cardClassName}`}
    >
      {leading !== "none" && <Skeleton tone="muted" className={`${leadingClass} shrink-0`} />}
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <Skeleton className={`h-3.5 max-w-full rounded-md ${titleWidth}`} />
        <Skeleton tone="muted" className={`h-2.5 max-w-full rounded-md ${subtitleWidth}`} />
      </div>
      {trailingWidth && <Skeleton tone="muted" className={`h-5 shrink-0 rounded-full ${trailingWidth}`} />}
    </div>
  );
}

/**
 * Matches the Home (`DashboardPage` + `DashboardSalesCard`) structure with clean,
 * understated M3 tonal placeholders across mobile and desktop.
 */
export function DashboardSkeleton({ kpiCount = 4 }: { kpiCount?: number }) {
  const safeKpiCount = Math.max(1, kpiCount);

  return (
    <div data-dashboard-canvas="" className="financial-surfaces pb-6 sm:pb-8">
      <div data-dashboard-split="" className="dashboard-layout-grid">
        <div className="dashboard-main-pane flex flex-col">
          {/* Order 1: Today's Sales Hero Card */}
          <div className="order-1 mb-3 rounded-3xl p-4 sm:p-5 bg-dashboard-card shadow-elevation-1">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton tone="muted" className="h-8 w-24 shrink-0 rounded-full" />
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <Skeleton className="h-9 sm:h-10 w-40 sm:w-48 max-w-full rounded-xl" />
              <Skeleton tone="muted" className="h-3 w-36 max-w-full rounded-md" />
            </div>

            <Skeleton className="mt-4 h-11 w-full rounded-xl" />
          </div>

          {/* Order 3: 2x2 Secondary KPI Grid */}
          <div className={`order-3 grid gap-2.5 sm:gap-3 ${safeKpiCount === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
            {Array.from({ length: safeKpiCount }).map((_, index) => (
              <div
                key={index}
                className="min-h-[clamp(6.75rem,6rem+2.5vw,8.25rem)] rounded-[var(--radius-card)] bg-dashboard-card p-3.5 shadow-elevation-1 flex flex-col justify-between"
              >
                <div className="flex flex-col gap-2">
                  <Skeleton tone="muted" className="h-3 w-16 rounded-md" />
                  <Skeleton className="h-5 w-24 rounded-md" />
                </div>
                <Skeleton tone="muted" className="h-2.5 w-16 rounded-md" />
              </div>
            ))}
          </div>

          {/* Order 5: Quick Sell List Preview */}
          <section className="order-5 mt-5">
            <SkeletonSectionHeader titleWidth="w-24" actionWidth="w-16" />
            <div className="flex flex-col gap-2">
              {["w-36", "w-44"].map((width, index) => (
                <div
                  key={index}
                  className="flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 rounded-2xl bg-dashboard-card px-4 py-3 shadow-elevation-1"
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <Skeleton className={`h-3.5 rounded-md ${width}`} />
                    <Skeleton tone="muted" className="h-2.5 w-20 rounded-md" />
                  </div>
                  <Skeleton className="h-8 w-16 rounded-full shrink-0" />
                </div>
              ))}
            </div>
          </section>

          {/* Order 6: Tablet & Desktop Summary Pair */}
          <section className="order-6 mt-5 hidden gap-3 md:grid md:grid-cols-2 lg:gap-4">
            <div className="flex flex-col gap-3 rounded-2xl bg-dashboard-card p-4 shadow-elevation-1">
              <SkeletonSectionHeader titleWidth="w-28" actionWidth="w-12" />
              <Skeleton tone="muted" className="h-2.5 w-full rounded-full" />
              <div className="flex items-center justify-between gap-4 pt-1">
                <Skeleton className="h-4 w-20 rounded-md" />
                <Skeleton tone="muted" className="h-4 w-20 rounded-md" />
              </div>
            </div>
            <div className="flex flex-col gap-2.5 rounded-2xl bg-dashboard-card p-4 shadow-elevation-1">
              <SkeletonSectionHeader titleWidth="w-24" actionWidth="w-12" />
              <Skeleton className="h-3.5 w-3/4 rounded-md" />
              <Skeleton tone="muted" className="h-3.5 w-2/3 rounded-md" />
            </div>
          </section>
        </div>

        <aside aria-hidden className="dashboard-side-pane flex flex-col">
          {/* Order 2: Thumb-Zone Quick Actions */}
          <section className="order-2 mb-4">
            <Skeleton className="mb-2 h-4 w-24 rounded-md" />
            <div className="dashboard-quick-actions-grid flex items-stretch gap-1.5 rounded-[calc(var(--radius-action)+0.25rem)] bg-dashboard-card p-1.5 shadow-elevation-1">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton
                  key={index}
                  tone="muted"
                  className="h-14 sm:h-16 flex-1 rounded-[var(--radius-action)]"
                />
              ))}
            </div>
          </section>

          {/* Order 5: Desktop Needs Restock */}
          <section className="order-5 hidden rounded-2xl bg-dashboard-card p-4 shadow-elevation-1 xl:flex xl:flex-col xl:gap-2.5">
            <SkeletonSectionHeader titleWidth="w-28" actionWidth="w-14" />
            <Skeleton className="h-3.5 w-4/5 rounded-md" />
            <Skeleton tone="muted" className="h-3.5 w-2/3 rounded-md" />
            <Skeleton tone="muted" className="h-3.5 w-3/4 rounded-md" />
          </section>

          {/* Order 6: Close Today's Register */}
          <div className="order-6 mt-5 xl:mt-0 dashboard-close-day-card flex items-center gap-3 rounded-2xl bg-dashboard-card p-4 shadow-elevation-1">
            <Skeleton tone="muted" className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 flex flex-col gap-1.5">
              <Skeleton className="h-3.5 w-36 max-w-full rounded-md" />
              <Skeleton tone="muted" className="h-2.5 w-44 max-w-full rounded-md" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/**
 * Matches the Sell (`/pos`) product grid and desktop right-hand live cart pane.
 */
export function PosSkeleton() {
  return (
    <div className="pos-split-shell flex flex-1 min-h-0 flex-col">
      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter flex items-center gap-[var(--filter-control-gap)] overflow-hidden bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg"
      >
        {["w-20", "w-24", "w-20"].map((width, index) => (
          <Skeleton
            key={index}
            tone={index === 0 ? "default" : "muted"}
            className={`h-[var(--filter-control-height)] shrink-0 rounded-full ${width}`}
          />
        ))}
      </div>

      <div className="pos-split-grid pt-1 pb-24 min-[840px]:pb-0" data-split-workspace="">
        <div className="pos-products-pane grid grid-cols-2 content-start gap-2.5 sm:grid-cols-3 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col gap-3 rounded-2xl bg-surface-container-low p-3.5"
            >
              <Skeleton tone="muted" className="h-10 w-10 rounded-xl" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-4/5 rounded-md" />
                <Skeleton tone="muted" className="h-3 w-1/2 rounded-md" />
              </div>
            </div>
          ))}
        </div>

        <aside
          aria-hidden
          className="pos-cart-pane justify-between rounded-[var(--radius-focus-block)] bg-surface-container-low p-4 shadow-elevation-1"
        >
          <div className="flex flex-col gap-3">
            <Skeleton className="h-5 w-32 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-lg" />
          </div>

          <div className="my-auto flex flex-col gap-2.5 py-6">
            <SkeletonListRow leading="none" titleWidth="w-32" subtitleWidth="w-20" cardClassName="bg-surface-container" />
            <SkeletonListRow leading="none" titleWidth="w-28" subtitleWidth="w-16" cardClassName="bg-surface-container" />
          </div>

          <Skeleton className="h-12 w-full rounded-full" />
        </aside>
      </div>
    </div>
  );
}

/**
 * Matches split-view workspaces (`Products`, `Sales`, `Contacts`, `Expenses`) with
 * sticky filter pills, left scrollable rows, and a clean desktop detail pane.
 */
export function SplitWorkspaceSkeleton({
  variant = "products",
}: {
  variant?: "products" | "sales" | "contacts" | "expenses";
}) {
  const leading =
    variant === "products"
      ? "thumb"
      : variant === "contacts"
        ? "avatar"
        : "icon";
  const showSummaryBanner = variant === "contacts";
  const rowWidths = ["w-40", "w-32", "w-44", "w-36", "w-40"];

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-2.5 pb-16 min-[840px]:pb-0">
      {showSummaryBanner && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container-low px-4 py-3.5">
          <div className="flex flex-col gap-1.5">
            <Skeleton tone="muted" className="h-3 w-28 rounded-md" />
            <Skeleton className="h-6 w-32 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      )}

      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter flex items-center justify-between gap-[var(--filter-control-gap)] bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <Skeleton className="h-[var(--filter-control-height)] w-24 shrink-0 rounded-full" />
          <Skeleton tone="muted" className="h-[var(--filter-control-height)] w-28 shrink-0 rounded-full" />
        </div>
        {(variant === "products" || variant === "expenses") && (
          <Skeleton className="h-[var(--control-compact-height)] w-24 shrink-0 rounded-[var(--radius-control)]" />
        )}
      </div>

      <div className="split-list-detail" data-split-workspace="">
        <div className="split-list-pane flex min-w-0 flex-col gap-2">
          {rowWidths.map((width, index) => (
            <SkeletonListRow
              key={index}
              leading={leading}
              titleWidth={width}
              subtitleWidth={index % 2 === 0 ? "w-28" : "w-20"}
              trailingWidth={variant === "products" ? "w-16" : undefined}
            />
          ))}
        </div>

        <aside
          aria-hidden
          className="split-detail-pane gap-5 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1"
        >
          <div className="flex items-center gap-3">
            <Skeleton tone="muted" className="h-12 w-12 shrink-0 rounded-2xl" />
            <div className="flex flex-col gap-1.5 min-w-0 flex-1">
              <Skeleton className="h-5 w-44 max-w-full rounded-md" />
              <Skeleton tone="muted" className="h-3 w-28 rounded-md" />
            </div>
          </div>

          <div className="rounded-2xl bg-surface-container p-4 flex flex-col gap-2">
            <Skeleton tone="muted" className="h-3 w-24 rounded-md" />
            <Skeleton className="h-8 w-36 rounded-lg" />
          </div>

          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton tone="muted" className="h-11 w-full rounded-xl" />
          </div>

          <div className="mt-auto flex gap-2.5 pt-2">
            <Skeleton className="h-11 flex-1 rounded-full" />
            <Skeleton tone="muted" className="h-11 w-28 rounded-full" />
          </div>
        </aside>
      </div>
    </div>
  );
}

/**
 * Matches `ReportsBody`: period bar, view tabs, profit/cash hero cards, and summary block.
 */
export function ReportsSkeleton() {
  return (
    <div className="financial-surfaces flex flex-col gap-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-10 w-60 max-w-full rounded-full" />
        <Skeleton tone="muted" className="h-9 w-24 rounded-full" />
      </div>

      <div className="flex gap-2">
        {["w-24", "w-20", "w-24"].map((width, index) => (
          <Skeleton key={index} tone={index === 0 ? "default" : "muted"} className={`h-9 rounded-full ${width}`} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, index) => (
          <div
            key={index}
            className="flex min-h-32 flex-col justify-between rounded-3xl bg-surface-container-low p-4 sm:p-5"
          >
            <Skeleton tone="muted" className="h-3.5 w-24 rounded-md" />
            <Skeleton className="h-8 w-36 rounded-lg" />
            <Skeleton tone="muted" className="h-3 w-28 rounded-md" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-surface-container-low p-4 flex flex-col gap-3">
        <SkeletonSectionHeader titleWidth="w-32" />
        <Skeleton tone="muted" className="h-28 w-full rounded-xl" />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className="rounded-2xl bg-surface-container-low p-4 flex flex-col gap-2.5">
            <SkeletonSectionHeader titleWidth="w-28" />
            <Skeleton className="h-4 w-3/4 rounded-md" />
            <Skeleton tone="muted" className="h-4 w-1/2 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Reusable single-column list skeleton for Purchases, Customers, Staff, Alerts,
 * Stock Count, and Auth-shell fallback states.
 */
export function CatalogListSkeleton({
  rows = 5,
  showFilterBar = false,
  showTabs = false,
  showHero = false,
  leading = "icon",
}: {
  rows?: number;
  showFilterBar?: boolean;
  showTabs?: boolean;
  showHero?: boolean;
  leading?: "icon" | "avatar" | "thumb" | "none";
}) {
  const widths = ["w-40", "w-32", "w-44", "w-36", "w-40"];

  return (
    <div className="flex flex-col gap-3 pb-10">
      {showTabs && (
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton tone="muted" className="h-9 w-24 rounded-full" />
        </div>
      )}

      {showHero && (
        <div className="rounded-3xl bg-surface-container-low p-4 flex flex-col gap-2.5">
          <Skeleton tone="muted" className="h-3.5 w-28 rounded-md" />
          <Skeleton className="h-8 w-40 rounded-xl" />
          <Skeleton tone="muted" className="h-3 w-32 rounded-md" />
        </div>
      )}

      {showFilterBar && (
        <div className="flex items-center gap-2 overflow-hidden">
          <Skeleton className="h-[var(--filter-control-height)] w-24 shrink-0 rounded-full" />
          <Skeleton tone="muted" className="h-[var(--filter-control-height)] w-24 shrink-0 rounded-full" />
        </div>
      )}

      <div className="flex flex-col gap-2">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonListRow
            key={index}
            leading={leading}
            titleWidth={widths[index % widths.length]!}
            subtitleWidth={index % 2 === 0 ? "w-28" : "w-20"}
            trailingWidth={leading === "none" ? "w-14" : undefined}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Matches single-record inspection/reconciliation screens (`Sale`, `Restock`, `Customer ledger`, `Close day`).
 */
export function ReceiptDetailSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-10">
      <div className="rounded-3xl bg-surface-container-low p-4 sm:p-5 flex flex-col gap-2.5">
        <Skeleton tone="muted" className="h-3.5 w-28 rounded-md" />
        <Skeleton className="h-9 w-40 rounded-xl" />
        <Skeleton tone="muted" className="h-3 w-44 max-w-full rounded-md" />
      </div>

      <div className="rounded-2xl bg-surface-container-low p-4 flex flex-col gap-2.5">
        <Skeleton className="h-4 w-24 rounded-md" />
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonListRow
            key={index}
            leading="none"
            titleWidth={index % 2 === 0 ? "w-40" : "w-32"}
            subtitleWidth="w-20"
            trailingWidth="w-16"
            cardClassName="bg-surface-container"
          />
        ))}
      </div>

      <div className="flex gap-2.5 pt-1">
        <Skeleton className="h-12 flex-1 rounded-full" />
        <Skeleton tone="muted" className="h-12 w-28 rounded-full" />
      </div>
    </div>
  );
}

/**
 * Matches multi-field creation/edit screens (`Add product`, `Edit product`, `Receive stock`, `Add expense`).
 */
export function FormDetailSkeleton({
  fieldGroups = 3,
  twoColumnPair = true,
}: {
  fieldGroups?: number;
  twoColumnPair?: boolean;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-10">
      {Array.from({ length: fieldGroups }).map((_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton tone="muted" className="h-3.5 w-24 rounded-md" />
          <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
        </div>
      ))}

      {twoColumnPair && (
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton tone="muted" className="h-3.5 w-20 rounded-md" />
              <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
            </div>
          ))}
        </div>
      )}

      <Skeleton className="mt-2 h-12 w-full rounded-[var(--radius-control)]" />
    </div>
  );
}

/**
 * Matches grouped menu/settings pages (`Settings`, `More`, `Profile`).
 */
export function SettingsListSkeleton({
  showProfileHero = true,
  groups = [3, 3],
}: {
  showProfileHero?: boolean;
  groups?: number[];
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-10">
      {showProfileHero && (
        <div className="flex items-center gap-3 rounded-2xl bg-surface-container-low px-4 py-3.5">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="flex flex-col gap-1.5 min-w-0 flex-1">
            <Skeleton className="h-4 w-36 rounded-md" />
            <Skeleton tone="muted" className="h-3 w-24 rounded-md" />
          </div>
        </div>
      )}

      {groups.map((count, groupIndex) => (
        <div key={groupIndex} className="flex flex-col gap-2">
          <Skeleton tone="muted" className="ml-1 h-3 w-20 rounded-md" />
          <div className="flex flex-col gap-2">
            {Array.from({ length: count }).map((_, rowIndex) => (
              <SkeletonListRow
                key={rowIndex}
                leading="icon"
                titleWidth={rowIndex % 2 === 0 ? "w-36" : "w-28"}
                subtitleWidth="w-40"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Matches Admin overview cards, search bar, and tenant list skeleton.
 */
export function AdminOverviewSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-40 rounded-lg" />
          <Skeleton tone="muted" className="h-4 w-56 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-10 w-24 rounded-full shrink-0" />
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex h-20 flex-col justify-between rounded-2xl bg-surface-container-low p-3.5">
            <Skeleton tone="muted" className="h-3 w-16 rounded" />
            <Skeleton className="h-6 w-12 rounded-md" />
          </div>
        ))}
      </div>

      <Skeleton className="h-14 w-full rounded-full" />

      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonListRow
            key={index}
            leading="avatar"
            titleWidth="w-44"
            subtitleWidth="w-28"
          />
        ))}
      </div>
    </div>
  );
}
