"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarDays } from "lucide-react";
import { RippleLink } from "@/components/ui/Ripple";
import { Skeleton } from "@/components/ui/Skeleton";
import { db } from "@/lib/db";
import { localDateKey, localDayBounds } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import { tenantArray } from "@/lib/local-tenant";
import { fromKobo, toKobo } from "@/lib/kobo";
import type { Sale } from "@/types/sale";
import storefront from "./storefront.module.css";

function StorefrontIllustration() {
  return (
    <div aria-hidden="true" className={storefront.storefront}>
      <span className={storefront.ground} />
      <span className={storefront.sign} />
      <span className={storefront.building} />
      <span className={storefront.window} />
      <span className={storefront.door} />
      <span className={storefront.awning}>
        <span /><span /><span /><span /><span /><span /><span />
      </span>
      <span className={storefront.plant} />
    </div>
  );
}



export function DashboardSalesCard({ branchId, viewerId, branchIds, canSell = false }: {
  branchId: string | null;
  viewerId: string | null;
  branchIds?: readonly string[];
  canSell?: boolean;
}) {
  const [selectedDay, setSelectedDay] = useState<string>();
  const [pickerUsedByPointer, setPickerUsedByPointer] = useState(false);
  const today = localDateKey();
  const day = selectedDay ?? today;
  const bounds = localDayBounds(day)!;
  const branchKey = JSON.stringify(branchIds ?? null);
  const result = useLiveQuery(async () => {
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
  }, [day, branchId, viewerId, branchKey]);
  const current = result?.day === day && result.branchId === branchId &&
    result.viewerId === viewerId && result.branchKey === branchKey ? result : undefined;
  const totals = current?.totals;
  const filters = new URLSearchParams({ date: day });
  if (branchId) filters.set("branch", branchId);
  if (viewerId) filters.set("own", "1");

  return (
    <section aria-labelledby="dashboard-sales-title" className="financial-surfaces mb-3 rounded-[var(--radius-focus-block)] bg-brand-container px-3 py-3 text-on-brand-container shadow-elevation-1 sm:px-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="dashboard-sales-title" className="text-[length:var(--font-size-title)] font-bold tracking-tight">
          {day === today ? (viewerId ? "Your sales today" : "Today's sales") : (viewerId ? "Your sales for the day" : "Sales for the day")}
        </h2>
        <label className={`relative inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container px-2.5 text-xs font-semibold text-on-surface has-[:active]:bg-surface-container-high ${pickerUsedByPointer ? "" : "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent"}`}>
          <CalendarDays size={15} aria-hidden />
          <span aria-hidden>{bounds.date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(bounds.date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) })}</span>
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
              if (value <= today && localDayBounds(value)) setSelectedDay(value === today ? undefined : value);
            }}
          />
        </label>
      </div>
      <div aria-live="polite" aria-busy={!current} className="mt-1 min-w-0">
        {!current ? (
          <Skeleton className="mt-2 h-10 w-36 rounded-xl" />
        ) : totals ? (
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere font-number text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">{formatCurrency(totals.total)}</p>
            <div className="w-20 shrink-0 overflow-hidden"><div className={storefront.crop}><StorefrontIllustration /></div></div>
          </div>
        ) : <p className="mt-2 text-sm">Couldn&apos;t load sales for this day. Open sales history to try again.</p>}
      </div>
      {current && totals && (
        <ul className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[length:var(--font-size-caption)] font-semibold tabular-nums">
          <li className="min-w-0 truncate">{totals.count} {totals.count === 1 ? "sale" : "sales"}</li>
          <li aria-hidden="true">·</li><li>{formatCurrency(totals.cash)} cash</li>
          <li aria-hidden="true">·</li><li>{formatCurrency(totals.credit)} credit</li>
        </ul>
      )}
      {totals && totals.other !== 0 && <p className="mt-1 text-center text-[length:var(--font-size-caption)]">{formatCurrency(totals.other)} other payments</p>}
      {current && totals && (() => {
        const hasNoSales = totals.count === 0 && totals.total === 0 && totals.cash === 0 && totals.credit === 0 && totals.other === 0;
        return (
          <RippleLink href={canSell && hasNoSales ? "/pos" : `/sales?${filters}`} className="mt-2 flex min-h-9 items-center justify-center rounded-full bg-brand-accent px-4 py-1.5 text-sm font-semibold text-brand-accent-contrast transition-colors hover:brightness-105">
            {canSell && hasNoSales ? "Make first sale" : "View sales & receipts"}
          </RippleLink>
        );
      })()}
    </section>
  );
}
