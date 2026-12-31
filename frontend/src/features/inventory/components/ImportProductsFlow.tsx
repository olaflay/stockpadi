"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Download,
  Upload,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";
import { SelectInput } from "@/components/ui/SelectInput";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import {
  parseProductFile,
  buildSampleExcel,
  buildErrorReportCsv,
  type ImportResult,
} from "@/features/inventory/product-import";
import { importProducts } from "@/features/inventory/import-products";
import { countActiveProducts } from "@/features/inventory/product-cap";
import { downloadBlob } from "@/lib/download-blob";
import { PRODUCT_CAP, PRODUCT_CAP_WARN_AT } from "@/config/limits";

const COLUMN_HELP: Array<{ label: string; note: string; required?: boolean }> = [
  { label: "Product name", note: "What your customers call it.", required: true },
  { label: "Cost price", note: "What you paid (numbers only, e.g. 1200).", required: true },
  { label: "Selling price", note: "What customers pay (numbers only, e.g. 1500).", required: true },
  { label: "Opening stock", note: "How many you have right now. Leave blank if zero." },
  { label: "Unit", note: "Piece, bag, bottle, tin…" },
  { label: "SKU / code", note: "Optional. Auto-filled if left blank." },
  { label: "Barcode", note: "Leave blank if the product has no barcode." },
  { label: "Low-stock alert", note: "Warn when stock reaches this number." },
  { label: "Expiry date", note: "Optional date like 2027-03-15." },
];

export interface ImportProductsFlowProps {
  variant?: "page" | "modal";
  onSuccess?: (importedCount: number) => void;
  onBusyChange?: (busy: boolean) => void;
}

/** Shared Excel/CSV product import workflow supporting both modal (bottom/sidebar) and fallback page views. */
export function ImportProductsFlow({
  variant = "modal",
  onSuccess,
  onBusyChange,
}: ImportProductsFlowProps) {
  const user = useCurrentUser();
  const { showToast } = useToast();

  const branches = useLiveQuery(() => tenantArray(db.branches), [], []);
  const [branchId, setBranchId] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [willExceedCap, setWillExceedCap] = useState(false);
  const [willWarnCap, setWillWarnCap] = useState(false);

  if (!hasCapability(user, "MANAGE_PRODUCTS")) {
    return (
      <div className={variant === "modal" ? "p-5" : ""}>
        <PermissionDenied requiredCapabilities={["MANAGE_PRODUCTS"]} />
      </div>
    );
  }

  const handleDownloadSample = async () => {
    try {
      const blob = await buildSampleExcel();
      downloadBlob(blob, "products-template.xlsx");
    } catch {
      showToast("Couldn't create the Excel sample. Please try again.", "danger");
    }
  };

  const handleDownloadErrorReport = () => {
    if (!result || result.errors.length === 0) return;
    const csv = buildErrorReportCsv(result.errors);
    downloadBlob(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), "import-errors.csv");
  };

  const processSelectedFile = async (selected: File | null | undefined) => {
    if (!selected) return;

    setFile(selected);
    setIsParsing(true);
    setWillExceedCap(false);
    setWillWarnCap(false);
    try {
      const parsed = await parseProductFile(selected);
      setResult(parsed);

      if (parsed.validRows.length > 0) {
        const used = await countActiveProducts();
        const projected = used + parsed.validRows.length;
        setWillExceedCap(projected > PRODUCT_CAP);
        setWillWarnCap(projected > PRODUCT_CAP_WARN_AT && projected <= PRODUCT_CAP);
      } else {
        setWillExceedCap(false);
        setWillWarnCap(false);
      }
    } catch (err) {
      const detail = err instanceof Error && err.message.trim() ? err.message : null;
      showToast(detail ?? "We couldn't read that file. Check it's an .xlsx, .csv, or .txt file and try again.", "danger");
      setResult(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    // Reset so re-selecting the same edited filename always fires onChange.
    event.target.value = "";
    await processSelectedFile(selected);
  };

  const handleDrop = async (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    await processSelectedFile(event.dataTransfer.files?.[0]);
  };

  const effectiveBranchId = branchId ?? (branches?.length === 1 ? branches[0].id : null);
  const hasInitialStock = result?.validRows.some((r) => r.hasInitialStock) ?? false;
  const invalidRowCount = result ? new Set(result.errors.filter((error) => error.rowNum > 1).map((error) => error.rowNum)).size : 0;

  const handleImport = async () => {
    if (!result || result.validRows.length === 0) return;
    if (result.errors.length > 0) {
      showToast("Fix every row first. Nothing is imported until the whole file is valid.", "warning");
      return;
    }
    if (hasInitialStock && !effectiveBranchId) {
      showToast("Choose which branch this quantity in stock is at first.", "warning");
      return;
    }
    if (willExceedCap) {
      showToast(`This import is above the ${PRODUCT_CAP}-product cap. Trim the file and try again.`, "danger");
      return;
    }

    setIsImporting(true);
    onBusyChange?.(true);
    try {
      await importProducts(result.validRows, user, effectiveBranchId);
      const count = result.validRows.length;
      showToast(
        `Imported ${count} product${count === 1 ? "" : "s"}. Saving in the background.`,
        "success",
      );
      onSuccess?.(count);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "We couldn't finish the import. Try again.", "danger");
    } finally {
      setIsImporting(false);
      onBusyChange?.(false);
    }
  };

  const isModal = variant === "modal";

  const uploadBody = (
    <>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed px-4 py-6 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent ${
          isDragging
            ? "border-brand-accent bg-brand-container/35"
            : "border-outline-variant/60 bg-surface hover:bg-surface-container-high/40"
        }`}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-container text-on-brand-container">
          {isParsing ? <Loader2 size={21} className="animate-spin" aria-hidden /> : <FileSpreadsheet size={21} aria-hidden />}
        </span>
        <span className="text-[length:var(--font-size-body-lg)] font-semibold text-on-surface">
          {isParsing ? "Reading file…" : file ? "Choose another file" : "Tap to choose Excel or CSV file"}
        </span>
        {!isParsing && (
          <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
            {file ? file.name : ".xlsx or .csv"}
          </span>
        )}
        <input type="file" accept=".xlsx,.txt,.csv" onChange={handleFileSelect} className="sr-only" />
      </label>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] bg-surface-container px-3.5 py-2.5">
        <span className="text-xs text-on-surface-muted">Need a template?</span>
        <button
          type="button"
          onClick={handleDownloadSample}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
        >
          <Download size={14} aria-hidden />
          Download sample
        </button>
      </div>

      <details className="mt-2 group">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 px-1 text-xs font-semibold text-brand-accent [&::-webkit-details-marker]:hidden">
          <HelpCircle size={15} aria-hidden />
          Column guide
        </summary>
        <ul className="mt-2 flex flex-col gap-2 rounded-[var(--radius-card)] bg-surface p-3.5">
          {COLUMN_HELP.map((col) => (
            <li key={col.label} className="flex flex-col gap-0.5">
              <p className="text-xs font-semibold text-on-surface">
                {col.label}
                {col.required && <span className="text-danger"> *</span>}
              </p>
              <p className="text-xs text-on-surface-muted">{col.note}</p>
            </li>
          ))}
        </ul>
      </details>

      {result && (
        <div role="status" aria-live="polite" className="mt-4 flex flex-col gap-3">
          <div className={`grid gap-2.5 ${invalidRowCount > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="flex items-center gap-2.5 rounded-xl bg-success/12 p-3 text-success">
              <CheckCircle2 size={18} aria-hidden />
              <div>
                <span className="block font-number text-[length:var(--font-size-title)] font-bold tabular-nums">
                  {result.validRows.length}
                </span>
                <span className="text-[length:var(--font-size-caption)]">
                  {result.validRows.length === 1 ? "Product ready" : "Products ready"}
                </span>
              </div>
            </div>
            {invalidRowCount > 0 && (
              <div className="flex items-center gap-2.5 rounded-xl bg-danger/12 p-3 text-danger">
                <AlertCircle size={18} aria-hidden />
                <div>
                  <span className="block font-number text-[length:var(--font-size-title)] font-bold tabular-nums">
                    {invalidRowCount}
                  </span>
                  <span className="text-[length:var(--font-size-caption)]">
                    {invalidRowCount === 1 ? "Row needs fixing" : "Rows need fixing"}
                  </span>
                </div>
              </div>
            )}
          </div>

          {result.totalOpeningStockUnits > 0 && (
            <p className="px-1 text-xs text-on-surface-muted">
              Includes <span className="font-number font-semibold text-on-surface">{result.totalOpeningStockUnits}</span> opening stock units
              {result.duplicateWarnings.length > 0 ? ` · ${result.duplicateWarnings.length} duplicate warning(s)` : ""}
            </p>
          )}

          {result.errors.length > 0 && (
            <div className="rounded-[var(--radius-card)] bg-surface p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-danger">
                  Fix {result.errors.length} {result.errors.length === 1 ? "issue" : "issues"} in your file, then upload again.
                </p>
                <button
                  type="button"
                  onClick={handleDownloadErrorReport}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-accent hover:underline"
                >
                  <Download size={13} aria-hidden />
                  Error CSV
                </button>
              </div>
              <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                {result.errors.map((err, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg bg-surface-container px-3 py-2 text-xs text-on-surface">
                    <AlertCircle size={14} aria-hidden className="mt-0.5 shrink-0 text-danger" />
                    <span>
                      <span className="font-semibold">Row {err.rowNum}:</span> {err.message}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {willWarnCap && !willExceedCap && (
            <p className="rounded-[var(--radius-card)] bg-warning/10 px-3.5 py-2.5 text-xs text-on-surface">
              This file brings you close to the {PRODUCT_CAP}-product limit.
            </p>
          )}
          {willExceedCap && (
            <p className="rounded-[var(--radius-card)] bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
              Above the {PRODUCT_CAP}-product store limit. Remove some rows and try again.
            </p>
          )}
        </div>
      )}
    </>
  );

  const actionFooter = result ? (
    <>
      {hasInitialStock && branches && branches.length > 1 && (
        <div className="mb-3">
          <label className="mb-1 block text-xs font-medium text-on-surface-muted">
            Branch for opening stock
          </label>
          <SelectInput value={branchId ?? ""} onChange={(e) => setBranchId(e.target.value)}>
            <option value="" disabled>Select a branch…</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </SelectInput>
        </div>
      )}

      <RippleButton
        type="button"
        onClick={handleImport}
        disabled={
          result.validRows.length === 0 || result.errors.length > 0 || isImporting || willExceedCap
        }
        className="flex min-h-[var(--touch-target-min)] w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
      >
        {isImporting ? (
          <>
            <Loader2 size={18} className="animate-spin" aria-hidden />
            Importing…
          </>
        ) : result.errors.length > 0 ? (
          <>
            <AlertCircle size={18} aria-hidden />
            Fix {result.errors.length} {result.errors.length === 1 ? "issue" : "issues"} first
          </>
        ) : (
          <>
            <Upload size={18} aria-hidden />
            Import {result.validRows.length} {result.validRows.length === 1 ? "product" : "products"}
          </>
        )}
      </RippleButton>
    </>
  ) : null;

  if (isModal) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 overscroll-contain">
          {uploadBody}
        </div>
        {actionFooter && (
          <div className="shrink-0 border-t border-outline-variant/25 bg-surface-container-low px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {actionFooter}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <section className="rounded-[var(--radius-focus-block)] bg-surface-container-low p-4 sm:p-5">
        {uploadBody}
      </section>
      {actionFooter && (
        <section className="rounded-[var(--radius-focus-block)] bg-surface-container-low p-4 sm:p-5">
          {actionFooter}
        </section>
      )}
    </>
  );
}
