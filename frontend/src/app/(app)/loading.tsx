import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";

/**
 * Fallback Next.js App Router streaming loading skeleton for the `(app)` route group.
 */
export default function AppLoading() {
  return <CatalogListSkeleton showHero showTabs rows={5} leading="icon" />;
}
