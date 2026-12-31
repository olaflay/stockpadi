"use client";

import { useState } from "react";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { CalendarDays, RotateCcw } from "lucide-react";
import { RippleLink } from "@/components/ui/Ripple";
import { Skeleton } from "@/components/ui/Skeleton";
import { db } from "@/lib/db";
import { localDateKey, localDayBounds } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import { tenantArray } from "@/lib/local-tenant";
import { fromKobo, toKobo } from "@/lib/kobo";
import type { Sale } from "@/types/sale";
import Image from "next/image";

export interface DashboardSalesTotals {
  count: number;
  total: number;
  cash: number;
  credit: number;
  other: number;
}

export function DashboardSalesCard({
  branchId,
  viewerId,
  branchIds,
  canSell = false,
  onDayChange,
  todayTotals,
}: {
  branchId: string | null;
  viewerId: string | null;
  branchIds?: readonly string[];
  canSell?: boolean;
  onDayChange?: (day: string, isToday: boolean) => void;
  todayTotals?: DashboardSalesTotals;
}) {
  const user = useCurrentUserOptional();
  const [selectedDay, setSelectedDay] = useState<string>();
  const [pickerUsedByPointer, setPickerUsedByPointer] = useState(false);
  const today = localDateKey();
  const day = selectedDay ?? today;
  const isToday = day === today;
  const bounds = localDayBounds(day)!;
  const formattedDay = bounds.date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(bounds.date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
  const branchKey = JSON.stringify(branchIds ?? null);

  function selectDay(nextDay: string | undefined) {
    setSelectedDay(nextDay);
    const resolved = nextDay ?? today;
    onDayChange?.(resolved, resolved === today);
  }

  const todayCount = todayTotals?.count;
  const todayTotal = todayTotals?.total;
  const todayCash = todayTotals?.cash;
  const todayCredit = todayTotals?.credit;
  const todayOther = todayTotals?.other;
  const hasTodayTotals = todayTotals !== undefined;

  const result = useCachedLiveQuery(
    "dashboard-sales-card",
    `${day}:${branchId ?? "all"}:${viewerId ?? "owner"}:${branchKey}`,
    async () => {
      if (isToday && hasTodayTotals) {
        return {
          day,
          branchId,
          viewerId,
          branchKey,
          totals: {
            count: todayCount ?? 0,
            total: todayTotal ?? 0,
            cash: todayCash ?? 0,
            credit: todayCredit ?? 0,
            other: todayOther ?? 0,
          },
        };
      }
      try {
        const sales = await tenantArray<Sale>(
          db.sales.where("createdAtLocal").between(bounds.start, bounds.end, true, false)
        );
        let total = 0, cash = 0, credit = 0, other = 0, count = 0;
        for (const sale of sales) {
          if (sale.voidedAt || (branchId && sale.branchId !== branchId) ||
              (viewerId && (sale.createdByUserId !== viewerId || !branchIds?.includes(sale.branchId)))) continue;
          count++;
          total += toKobo(sale.total);
          for (const payment of sale.payments) {
            if (payment.method === "cash") cash += toKobo(payment.amount);
            else if (payment.method === "credit") credit += toKobo(payment.amount);
            else other += toKobo(payment.amount);
          }
        }
        return { day, branchId, viewerId, branchKey, totals: {
          count, total: fromKobo(total), cash: fromKobo(cash), credit: fromKobo(credit), other: fromKobo(other),
        } };
      } catch {
        return { day, branchId, viewerId, branchKey, totals: null };
      }
    },
    [day, isToday, branchId, viewerId, branchKey, hasTodayTotals, todayCount, todayTotal, todayCash, todayCredit, todayOther],
    user?.businessId,
  );
  const current = isToday && todayTotals !== undefined
    ? { day, branchId, viewerId, branchKey, totals: todayTotals }
    : (result?.day === day && result.branchId === branchId &&
      result.viewerId === viewerId && result.branchKey === branchKey ? result : undefined);
  const totals = current?.totals;
  const filters = new URLSearchParams({ date: day });
  if (branchId) filters.set("branch", branchId);
  if (viewerId) filters.set("own", "1");

  return (
    <section
      aria-labelledby="dashboard-sales-title"
      className={`financial-surfaces mb-3 rounded-[var(--radius-focus-block)] px-3 py-2.5 shadow-elevation-1 transition-colors sm:px-4 sm:py-3 ${
        isToday
          ? "bg-brand-container text-on-brand-container"
          : "bg-surface-container text-on-surface"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="dashboard-sales-title" className="truncate text-[clamp(1.1875rem,1.05rem+0.55vw,1.375rem)] font-bold leading-tight tracking-tight">
            {isToday
              ? (viewerId ? "Your sales today" : "Today's sales")
              : (viewerId ? `Your sales · ${formattedDay}` : formattedDay)}
          </h2>
          {!isToday && (
            <p className="mt-0.5 text-xs font-medium text-on-surface-muted">
              Past day · read-only
            </p>
          )}
        </div>

        <label className={`relative inline-flex min-h-[var(--filter-control-height)] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-on-surface before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] ${isToday ? "bg-surface-container has-[:active]:bg-surface-container-high" : "bg-surface-container-high has-[:active]:bg-surface-container-highest"} ${pickerUsedByPointer ? "" : "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent"}`}>
          <CalendarDays size={15} aria-hidden />
          <span aria-hidden>{isToday ? formattedDay : "Change"}</span>
          <input
            aria-label="Sales date"
            type="date"
            value={day}
            max={today}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full"
            onPointerDown={() => setPickerUsedByPointer(true)}
            onBlur={() => setPickerUsedByPointer(false)}
            onClick={(event) => {
              try { event.currentTarget.showPicker?.(); } catch { /* The native input remains usable. */ }
            }}
            onChange={(event) => {
              const value = event.target.value;
              if (value <= today && localDayBounds(value)) selectDay(value === today ? undefined : value);
            }}
          />
        </label>
      </div>

      <div aria-live="polite" aria-busy={!current} className="mt-1.5 min-w-0">
        {!current ? (
          <Skeleton className="mt-1 h-12 w-40 rounded-xl" />
        ) : totals ? (
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1 pb-0.5">
              <p className="min-w-0 wrap-anywhere font-number text-[clamp(2.125rem,1.7rem+2vw,2.75rem)] font-bold leading-[1.05] tracking-tight tabular-nums">
                {formatCurrency(totals.total)}
              </p>
              {!isToday && totals.count === 0 && totals.total === 0 ? (
                <p className="mt-1 text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
                  No sales recorded on {formattedDay}
                </p>
              ) : (
                <ul className={`mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[length:var(--font-size-caption)] font-semibold leading-snug tabular-nums ${isToday ? "opacity-90" : "text-on-surface-muted"}`}>
                  <li className="min-w-0">{totals.count} {totals.count === 1 ? "sale" : "sales"}</li>
                  <li aria-hidden="true">·</li><li>{formatCurrency(totals.cash)} cash</li>
                  <li aria-hidden="true">·</li><li>{formatCurrency(totals.credit)} credit</li>
                </ul>
              )}
              {totals.other !== 0 && (
                <p className={`mt-0.5 text-[length:var(--font-size-caption)] leading-snug ${isToday ? "opacity-85" : "text-on-surface-muted"}`}>
                  {formatCurrency(totals.other)} other payments
                </p>
              )}
            </div>
            <span className="dashboard-art-glow relative shrink-0 self-end -mb-0.5">
              <Image
                src="/illustrations/retail-store.webp"
                alt=""
                aria-hidden
                width={320}
                height={320}
                priority
                unoptimized
                className={`h-[var(--dashboard-hero-art-h)] w-[var(--dashboard-hero-art-w)] shrink-0 object-contain ${isToday ? "opacity-95" : "opacity-65 grayscale-[25%]"}`}
              />
            </span>
          </div>
        ) : <p className="mt-2 text-sm">Couldn&apos;t load sales for this day. Open sales history to try again.</p>}
      </div>

      {current && totals && (() => {
        const hasNoSales = totals.count === 0 && totals.total === 0 && totals.cash === 0 && totals.credit === 0 && totals.other === 0;
        if (!isToday) {
          return (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {!hasNoSales && (
                <RippleLink
                  href={`/sales?${filters}`}
                  className="flex min-h-11 flex-1 items-center justify-center rounded-full bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                >
                  View sales &amp; receipts
                </RippleLink>
              )}
              <button
                type="button"
                onClick={() => selectDay(undefined)}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-surface-container-high px-4 text-sm font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest ${hasNoSales ? "w-full" : "shrink-0"}`}
              >
                <RotateCcw size={15} aria-hidden />
                <span>Back to today</span>
              </button>
            </div>
          );
        }
        return (
          <RippleLink
            href={canSell && hasNoSales ? "/pos" : `/sales?${filters}`}
            className="mt-2 flex min-h-12 items-center justify-center rounded-[calc(var(--radius-focus-block)-0.75rem)] sm:rounded-[calc(var(--radius-focus-block)-1rem)] bg-brand-accent px-4 py-1.5 text-sm font-semibold text-brand-accent-contrast transition-colors hover:brightness-105"
          >
            {canSell && hasNoSales ? "Make first sale" : "View sales & receipts"}
          </RippleLink>
        );
      })()}
    </section>
  );
}
