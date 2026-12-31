"use client";

import { usePathname, useRouter } from "next/navigation";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { ImportProductsFlow } from "@/features/inventory/components/ImportProductsFlow";

export default function ImportProductsPage() {
  const router = useRouter();
  const backFallback = usePathname().startsWith("/more/") ? "/more" : "/products";
  const user = useCurrentUser();

  if (!hasCapability(user, "MANAGE_PRODUCTS")) {
    return (
      <div>
        <ScreenHeader title="Import products" fallbackHref={backFallback} />
        <PermissionDenied requiredCapabilities={["MANAGE_PRODUCTS"]} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pb-8">
      <ScreenHeader title="Import products" fallbackHref={backFallback} />
      <ImportProductsFlow variant="page" onSuccess={() => router.push("/products")} />
    </div>
  );
}
