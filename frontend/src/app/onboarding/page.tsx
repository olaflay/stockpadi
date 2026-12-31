"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db, SESSION_SINGLETON_ID, type LocalCategory } from "@/lib/db";
import { BUSINESS_TYPE_TEMPLATES } from "@/config/business-types";
import { getBrandingConfig } from "@/config/branding";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { enqueueOutboxWrite } from "@/features/sync/enqueue-outbox-write";
import { getLocalBusinessId, tenantArray } from "@/lib/local-tenant";
import type { Product } from "@/types/product";
import {
  OnboardingStep,
  OnboardingState,
  FirstProductDraft,
} from "@/features/onboarding/types";
import {
  StepWelcomeSlide,
  StepFirstProduct,
} from "@/features/onboarding/components";
import { isOnboardingDone, markOnboardingDone } from "@/features/onboarding/post-approval-route";

const STEPS: OnboardingStep[] = ["welcome", "preview", "first_product"];

function categoryKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function prepareDefaultCategories(template: (typeof BUSINESS_TYPE_TEMPLATES)[number], businessId: string, existing: LocalCategory[]) {
  const existingByName = new Map(existing.map((category) => [categoryKey(category.name), category]));
  const records = template.defaultCategories.map((name) => existingByName.get(categoryKey(name)) ?? {
    id: crypto.randomUUID(),
    businessId,
    name,
  });
  return { records, created: records.filter((category) => !existing.some((candidate) => candidate.id === category.id)) };
}

export default function OnboardingPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const branding = getBrandingConfig();
  const [checking, setChecking] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [step, setStep] = useState<OnboardingStep>("welcome");
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);

  const defaultTemplate =
    BUSINESS_TYPE_TEMPLATES.find((t) => t.id === "general_retail") ||
    BUSINESS_TYPE_TEMPLATES[0];

  const [state, setState] = useState<OnboardingState>({
    businessName: "",
    businessTypeId: defaultTemplate.id,
    firstProduct: {
      name: "",
      costPrice: "",
      sellPrice: "",
      openingStock: "",
      unitLabel: "piece",
      lowStockThreshold: 5,
    },
  });

  useEffect(() => {
    async function init() {
      const profile = await getActiveBusinessProfile();
      const productCount = (await tenantArray(db.products)).length;
      const saleCount = (await tenantArray(db.sales)).length;
      const session = await db.session.get(SESSION_SINGLETON_ID);

      if (session?.userId) {
        const localUser = await db.localUsers.get(session.userId);
        setEmailVerified(localUser?.emailVerified ?? false);
      } else {
        setEmailVerified(null);
      }

      const businessId = profile?.businessId ?? (await getLocalBusinessId());
      const doneLocally = isOnboardingDone(businessId);

      // Returning shops never re-run onboarding, even after logging out and back in.
      if (profile && (productCount > 0 || saleCount > 0 || doneLocally)) {
        router.replace("/dashboard");
        return;
      }

      if (profile?.name) {
        setState((prev) => ({
          ...prev,
          businessName: profile.name,
          businessTypeId: profile.businessTypeId || prev.businessTypeId,
        }));
      }
      setChecking(false);
    }
    void init();
  }, [router]);

  const currentStepIndex = STEPS.indexOf(step);

  function handleBack() {
    if (currentStepIndex > 0) {
      setStep(STEPS[currentStepIndex - 1]);
    }
  }

  async function handleFinish(destination: "/pos" | "/dashboard" = "/dashboard", includeFirstProduct = false) {
    setIsSaving(true);
    const template =
      BUSINESS_TYPE_TEMPLATES.find((t) => t.id === state.businessTypeId) ||
      defaultTemplate;

    const now = new Date().toISOString();

    try {
      const existingProfile = await getActiveBusinessProfile();
      const session = await db.session.get(SESSION_SINGLETON_ID);
      const user = session?.userId ? await db.localUsers.get(session.userId) : null;
      const businessId = existingProfile?.businessId ?? user?.businessId ?? (await getLocalBusinessId());
      if (!businessId) throw new Error("Your business account is not ready yet. Please reconnect and try again.");

      const existingBranches = await tenantArray(db.branches);
      const existingCategories = await tenantArray(db.categories);
      const primaryBranch = existingBranches.find((branch) => branch.isActive && branch.isPrimary) ?? existingBranches.find((branch) => branch.isActive);
      const branchId = primaryBranch?.id || crypto.randomUUID();

      await db.transaction(
        "rw",
        [
          db.businessProfile,
          db.categories,
          db.branches,
          db.products,
          db.stockMovements,
          db.outbox,
        ],
        async () => {
          // Preserve existing business name from registration; never overwrite with a generic placeholder.
          await db.businessProfile.put({
            id: businessId,
            businessId,
            name: existingProfile?.name?.trim() || state.businessName.trim() || "My Shop",
            businessTypeId: existingProfile?.businessTypeId || template.id,
            currency: existingProfile?.currency || "NGN",
          });

          // Default categories only; never inject fake products into the live ledger.
          const { records: categoryRecords, created: newCategories } = prepareDefaultCategories(template, businessId, existingCategories);
          await db.categories.bulkPut(categoryRecords);
          for (const category of newCategories) {
            await enqueueOutboxWrite(category.id, "category", category, now, { entityId: category.id });
          }
          const defaultCategoryId = categoryRecords[0]?.id || null;

          if (!primaryBranch) {
            await db.branches.add({
              id: branchId,
              businessId,
              name: "Main branch",
              isActive: true,
              isPrimary: true,
            });
            await enqueueOutboxWrite(branchId, "branch", { id: branchId, name: "Main branch", isActive: true, isPrimary: true }, now, { entityId: branchId });
          }

          // Only create a product when the vendor explicitly enters their own real item.
          if (
            includeFirstProduct &&
            state.firstProduct.name.trim() &&
            typeof state.firstProduct.sellPrice === "number" &&
            state.firstProduct.sellPrice > 0
          ) {
            const firstProdId = crypto.randomUUID();
            const firstProduct: Product = {
              id: firstProdId,
              businessId,
              sku: "PROD-001",
              barcode: null,
              name: state.firstProduct.name.trim(),
              categoryId: defaultCategoryId,
              brandId: null,
              unitLabel: state.firstProduct.unitLabel || "piece",
              altUnitLabel: null,
              altUnitConversionFactor: null,
              altUnitSellPrice: null,
              costPrice:
                typeof state.firstProduct.costPrice === "number"
                  ? state.firstProduct.costPrice
                  : 0,
              sellPrice: state.firstProduct.sellPrice,
              expiryTracking: "off",
              expiryDate: null,
              lowStockThreshold: state.firstProduct.lowStockThreshold || 5,
              version: 1,
              updatedAt: now,
            };
            await db.products.put(firstProduct);
            await enqueueOutboxWrite(firstProdId, "product", firstProduct, now, { entityId: firstProdId, dependsOn: defaultCategoryId ? [defaultCategoryId] : undefined });

            const openingQty =
              typeof state.firstProduct.openingStock === "number" &&
              Number.isInteger(state.firstProduct.openingStock) &&
              state.firstProduct.openingStock > 0
                ? state.firstProduct.openingStock
                : 0;

            if (openingQty > 0) {
              const firstMovementId = crypto.randomUUID();
              const firstMovement = {
                id: firstMovementId,
                clientId: firstMovementId,
                businessId,
                branchId,
                productId: firstProdId,
                quantityDelta: openingQty,
                source: "initial_stock" as const,
                sourceReferenceId: null,
                reasonCode: "initial_stock" as const,
                createdAtLocal: now,
                createdAt: now,
                createdByUserId: user?.id || "owner",
              };
              await db.stockMovements.put(firstMovement);
              await enqueueOutboxWrite(firstMovementId, "stock_adjustment", firstMovement, now, { dependsOn: [branchId, firstProdId] });
            }
          }
        }
      );

      markOnboardingDone(businessId);

      if (includeFirstProduct && state.firstProduct.name.trim()) {
        showToast("First item saved. Ready to sell.", "success");
      }
      router.push(destination);
    } catch (err) {
      console.error("Failed to complete onboarding:", err);
      showToast("Failed to save settings. Please try again.", "danger");
      setIsSaving(false);
    }
  }

  if (checking) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-6 py-10">
        <div className="flex items-center justify-between">
          <Skeleton tone="muted" className="h-9 w-9 rounded-full" />
          <Skeleton tone="muted" className="h-2.5 w-24 rounded-full" />
        </div>
        <div className="my-auto flex flex-col items-center gap-4">
          <Skeleton className="h-52 w-52 rounded-full" />
          <Skeleton className="h-7 w-52 rounded-lg" />
          <Skeleton tone="muted" className="h-4 w-64 rounded-md" />
        </div>
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-surface px-6">
      <div className="flex min-h-[48px] items-center justify-between pt-6 pb-2">
        {currentStepIndex > 0 ? (
          <button
            type="button"
            onClick={handleBack}
            className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-surface-container"
            aria-label="Go back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : (
          <div className="w-10" />
        )}

        <div
          role="progressbar"
          aria-valuenow={currentStepIndex + 1}
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-label={`Step ${currentStepIndex + 1} of ${STEPS.length}`}
          className="flex items-center gap-1.5"
        >
          {STEPS.map((s, idx) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === currentStepIndex
                  ? "w-6 bg-brand-accent"
                  : idx < currentStepIndex
                  ? "w-2 bg-brand-accent/40"
                  : "w-2 bg-surface-container-highest"
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => handleFinish("/dashboard", false)}
          disabled={isSaving}
          className="min-h-10 rounded-full px-2.5 text-xs font-semibold text-on-surface-muted transition-colors hover:text-on-surface"
        >
          Skip
        </button>
      </div>

      {emailVerified === false && (
        <div className="my-2 flex items-center gap-3 rounded-2xl bg-warning-container p-3 text-xs text-on-warning-container">
          <AlertTriangle size={18} className="shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 leading-snug">
            Verify your email to sync across devices.
          </p>
          <button
            type="button"
            onClick={() => router.push("/verify-email")}
            className="shrink-0 rounded-full bg-warning px-3 py-1.5 text-xs font-semibold text-on-warning transition-opacity hover:opacity-90"
          >
            Verify
          </button>
        </div>
      )}

      <div key={step} className="flex flex-1 flex-col animate-onboarding-step-in">
        {step === "welcome" && (
          <StepWelcomeSlide
            imageSrc="/illustrations/onboarding-vendor.webp"
            eyebrow={state.businessName ? `Welcome, ${state.businessName}` : `Welcome to ${branding.businessName}`}
            title="Your shop, right in your hand"
            description="Record sales fast, track every item, and keep selling even when network drops."
            priority
            onNext={() => setStep("preview")}
          />
        )}

        {step === "preview" && (
          <StepWelcomeSlide
            phonePreview={{
              lightSrc: "/illustrations/onboarding-ui-light.webp",
              darkSrc: "/illustrations/onboarding-ui-dark.webp",
              alt: "Payment and customer credit screen preview",
            }}
            eyebrow="Simple & fast"
            title="Made for everyday selling"
            description="Tap items, take cash, transfer, POS, or credit, and see who owes you in one place."
            onNext={() => setStep("first_product")}
          />
        )}

        {step === "first_product" && (
          <StepFirstProduct
            firstProduct={state.firstProduct}
            onChangeFirstProduct={(prod: FirstProductDraft) =>
              setState((prev) => ({ ...prev, firstProduct: prod }))
            }
            onFinishWithProduct={() => handleFinish("/pos", true)}
            onSkipProduct={() => handleFinish("/dashboard", false)}
            isSaving={isSaving}
          />
        )}
      </div>
    </div>
  );
}
