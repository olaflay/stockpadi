/**
 * Single source of truth for date and time calculations in OjàPadi.
 * Handles local timezone midnight boundaries (WAT / UTC+1) accurately
 * so that offline ledger queries never clip transactions across days.
 */

export type ReportPeriod = "today" | "yesterday" | "week" | "month" | "all_time" | "custom";
export type DateOption = "today" | "yesterday" | "custom";

export function localDateKey(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0"))
    .join("-");
}

/** Local calendar day as an inclusive start and exclusive next midnight. */
export function localDayBounds(key: string | null) {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(`${key}T00:00:00`);
  if (!Number.isFinite(date.getTime()) || localDateKey(date) !== key) return null;
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  next.setHours(0, 0, 0, 0);
  return { date, start: date.toISOString(), end: next.toISOString() };
}

/**
 * Resolves an ISO 8601 timestamp from a user date selection ("today" | "yesterday" | "custom").
 * Preserves the current local time of day while safely mapping the calendar date.
 */
export function resolveDateOptionIso(
  dateOption: DateOption,
  customDate?: string,
  referenceDate = new Date()
): string {
  if (dateOption === "yesterday") {
    const yesterday = new Date(referenceDate);
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString();
  }
  if (dateOption === "custom" && customDate) {
    const [year, month, day] = customDate.split("-").map(Number);
    if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
      const target = new Date(
        year,
        month - 1,
        day,
        referenceDate.getHours(),
        referenceDate.getMinutes(),
        referenceDate.getSeconds(),
        referenceDate.getMilliseconds()
      );
      return target.toISOString();
    }
  }
  return referenceDate.toISOString();
}

/**
 * Returns the ISO 8601 UTC timestamp representing 00:00:00.000 local time today.
 * e.g., On a device in Lagos (UTC+1) on Aug 30 2026, 00:00 local time is "2026-08-29T23:00:00.000Z".
 */
export function getStartOfTodayIso(referenceDate = new Date()): string {
  const d = new Date(referenceDate);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Returns the ISO 8601 UTC timestamp representing 23:59:59.999 local time today.
 */
export function getEndOfTodayIso(referenceDate = new Date()): string {
  const d = new Date(referenceDate);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

/**
 * Returns the ISO 8601 UTC timestamp representing 00:00:00.000 local time yesterday.
 */
export function getStartOfYesterdayIso(referenceDate = new Date()): string {
  const d = new Date(referenceDate);
  d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Returns the ISO 8601 UTC timestamp representing 23:59:59.999 local time yesterday.
 */
export function getEndOfYesterdayIso(referenceDate = new Date()): string {
  const d = new Date(referenceDate);
  d.setDate(d.getDate() - 1);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

/**
 * Returns the ISO timestamp for the start of the week (00:00:00.000 local time).
 * Default week start is Sunday (matching existing reports/tests and JS convention).
 */
export function getStartOfWeekIso(referenceDate = new Date(), weekStartsOn: "sunday" | "monday" = "sunday"): string {
  const d = new Date(referenceDate);
  const day = d.getDay();
  const diff = weekStartsOn === "monday" ? (day === 0 ? -6 : 1 - day) : -day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Returns the ISO timestamp for the 1st of the current month (00:00:00.000 local time).
 */
export function getStartOfMonthIso(referenceDate = new Date()): string {
  const d = new Date(referenceDate);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Maps a report period to its start and optional end bounds.
 */
export function getPeriodBoundsIso(
  period: ReportPeriod,
  referenceDate = new Date(),
  customRange?: { start: string; end: string }
): { start: string; end?: string } {
  switch (period) {
    case "today":
      return { start: getStartOfTodayIso(referenceDate) };
    case "yesterday":
      return { start: getStartOfYesterdayIso(referenceDate), end: getEndOfYesterdayIso(referenceDate) };
    case "week":
      return { start: getStartOfWeekIso(referenceDate) };
    case "month":
      return { start: getStartOfMonthIso(referenceDate) };
    case "all_time":
      return { start: "1970-01-01T00:00:00.000Z" };
    case "custom": {
      let endIso: string | undefined = undefined;
      if (customRange?.end) {
        const endDate = new Date(customRange.end);
        if (/^\d{4}-\d{2}-\d{2}$/.test(customRange.end)) {
          endDate.setHours(23, 59, 59, 999);
        }
        endIso = endDate.toISOString();
      }
      return {
        start: customRange?.start ? new Date(customRange.start).toISOString() : getStartOfTodayIso(referenceDate),
        end: endIso,
      };
    }
  }
}

/**
 * Backwards-compatible period start mapping.
 */
export function getPeriodStartIso(period: ReportPeriod, referenceDate = new Date()): string {
  return getPeriodBoundsIso(period, referenceDate).start;
}

/**
 * Checks if two ISO timestamps fell on the same calendar day in the device's local timezone.
 */
export function isSameLocalDay(dateA: string | Date, dateB: string | Date): boolean {
  const a = new Date(dateA);
  const b = new Date(dateB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Formats an ISO "YYYY-MM-DD" date into "dd/mm/yy" (e.g. "01/09/26") for compact mobile display.
 */
export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const [, year, month, day] = match;
  return `${day}/${month}/${year.slice(2)}`;
}

/**
 * Inverse of formatShortDate: "01/09/26" -> "2026-09-01". Returns null while incomplete/invalid.
 */
export function isoDateFromShort(shortDate: string): string | null {
  const match = shortDate.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const numDay = Number(day);
  const numMonth = Number(month);
  if (numMonth < 1 || numMonth > 12 || numDay < 1 || numDay > 31) return null;
  return `20${year}-${month}-${day}`;
}

// Backwards-compatible aliases
export const formatExpiryForDisplay = formatShortDate;
export const parseShortExpiryInput = isoDateFromShort;

/**
 * Formats an ISO timestamp into "Oct 3rd, 20:02:18" or "Sep 29th, 18:45:01".
 */
export function formatTransactionTimestamp(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[d.getMonth()];
  const day = d.getDate();
  const suffix =
    day === 1 || day === 21 || day === 31
      ? "st"
      : day === 2 || day === 22
      ? "nd"
      : day === 3 || day === 23
      ? "rd"
      : "th";
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const seconds = String(d.getSeconds()).padStart(2, "0");
  return `${month} ${day}${suffix}, ${hours}:${minutes}:${seconds}`;
}

/**
 * Returns "YYYY-MM" key for grouping by month.
 */
export function getMonthYearKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return "Unknown";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Formats "2026-10" -> "Oct 2026".
 */
export function formatMonthYear(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const [, year, monthNum] = match;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mIndex = parseInt(monthNum, 10) - 1;
  const monthName = months[mIndex] || monthNum;
  return `${monthName} ${year}`;
}


/**
 * Formats an ISO timestamp into a compact relative label for alerts and feeds
 * ("Just now", "5m ago", "3h ago", "Yesterday", "12 Dec", "12 Dec 2025").
 */
export function formatRelativeTime(isoDate: string | null | undefined, now = new Date()): string {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (!Number.isFinite(date.getTime())) return "";
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return "Just now";
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24 && isSameLocalDay(date, now)) return `${diffHr}h ago`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) return "Yesterday";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const label = `${date.getDate()} ${months[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}
