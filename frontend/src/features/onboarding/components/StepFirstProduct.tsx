"use client";

import Image from "next/image";
import { FirstProductDraft } from "../types";
import { TextInput } from "@/components/ui/TextInput";
import { RippleButton } from "@/components/ui/Ripple";
import { ArrowRight, TrendingUp } from "lucide-react";
import { formatCurrency, formatCurrencyLabel } from "@/lib/format";

interface StepFirstProductProps {
  firstProduct: FirstProductDraft;
  onChangeFirstProduct: (product: FirstProductDraft) => void;
  onFinishWithProduct: () => void;
  onSkipProduct: () => void;
  isSaving: boolean;
}

export function StepFirstProduct({
  firstProduct,
  onChangeFirstProduct,
  onFinishWithProduct,
  onSkipProduct,
  isSaving,
}: StepFirstProductProps) {
  const cost = typeof firstProduct.costPrice === "number" ? firstProduct.costPrice : 0;
  const sell = typeof firstProduct.sellPrice === "number" ? firstProduct.sellPrice : 0;
  const profit = sell > 0 && cost > 0 ? sell - cost : null;
  const marginPercent = sell > 0 && profit !== null ? ((profit / sell) * 100).toFixed(1) : null;

  const hasName = firstProduct.name.trim().length > 0;
  const hasSellPrice = typeof firstProduct.sellPrice === "number" && firstProduct.sellPrice > 0;
  const isValid = hasName && hasSellPrice;

  return (
    <div className="flex flex-1 flex-col justify-between gap-5">
      <div className="flex flex-col items-center pt-2 text-center">
        <div className="relative mb-4 flex h-28 w-28 items-center justify-center rounded-full bg-surface-container/80">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-3 rounded-full bg-brand-container/50 blur-lg"
          />
          <Image
            src="/illustrations/retail-receipt.webp"
            alt=""
            aria-hidden
            width={200}
            height={200}
            unoptimized
            className="relative z-10 h-24 w-24 object-contain select-none"
          />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-on-surface">
          Add your first item
        </h1>
        <p className="mt-1 max-w-xs text-sm text-on-surface-muted">
          Try adding one real product now, or skip and start from Home.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4">
        <label className="flex flex-col gap-1.5 text-left">
          <span className="text-xs font-semibold text-on-surface">Product name</span>
          <TextInput
            value={firstProduct.name}
            onChange={(e) =>
              onChangeFirstProduct({ ...firstProduct, name: e.target.value })
            }
            placeholder="e.g. Crate of Eggs"
            enterKeyHint="next"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-left">
            <span className="text-xs font-semibold text-on-surface">
              Sell ({formatCurrencyLabel()})
            </span>
            <TextInput
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              value={firstProduct.sellPrice === "" ? "" : firstProduct.sellPrice}
              onChange={(e) => {
                const val = e.target.value === "" ? "" : Number(e.target.value);
                onChangeFirstProduct({ ...firstProduct, sellPrice: val });
              }}
              placeholder="1500"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-left">
            <span className="text-xs font-medium text-on-surface-muted">
              Cost (optional)
            </span>
            <TextInput
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              value={firstProduct.costPrice === "" ? "" : firstProduct.costPrice}
              onChange={(e) => {
                const val = e.target.value === "" ? "" : Number(e.target.value);
                onChangeFirstProduct({ ...firstProduct, costPrice: val });
              }}
              placeholder="1200"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1.5 text-left">
          <span className="text-xs font-medium text-on-surface-muted">
            Opening stock (optional)
          </span>
          <TextInput
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            enterKeyHint="done"
            value={firstProduct.openingStock === "" ? "" : firstProduct.openingStock}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                onChangeFirstProduct({ ...firstProduct, openingStock: "" });
                return;
              }
              const parsed = Math.max(0, Math.floor(Number(raw)));
              onChangeFirstProduct({
                ...firstProduct,
                openingStock: Number.isFinite(parsed) ? parsed : "",
              });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && isValid && !isSaving) {
                e.preventDefault();
                onFinishWithProduct();
              }
            }}
            placeholder="0"
          />
        </label>

        {profit !== null && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
              profit >= 0
                ? "bg-success-container/75 text-on-success-container"
                : "bg-danger-container text-on-danger-container"
            }`}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {profit >= 0 ? "Profit:" : "Loss:"}{" "}
              <strong className="font-number tabular-nums">{formatCurrency(Math.abs(profit))}</strong>
            </span>
            <span className="rounded-full bg-surface/60 px-2 py-0.5 font-number font-bold tabular-nums">
              {marginPercent}%
            </span>
          </div>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 pb-8">
        <RippleButton
          type="button"
          onClick={isValid ? onFinishWithProduct : onSkipProduct}
          disabled={isSaving}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
        >
          <span>
            {isSaving
              ? "Opening shop…"
              : isValid
              ? "Save & start selling"
              : "Go to Home"}
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </RippleButton>
        {isValid && (
          <button
            type="button"
            onClick={onSkipProduct}
            disabled={isSaving}
            className="min-h-11 rounded-full text-sm font-semibold text-on-surface-muted transition-colors hover:text-on-surface disabled:opacity-50"
          >
            Skip, I&apos;ll add later
          </button>
        )}
      </div>
    </div>
  );
}
