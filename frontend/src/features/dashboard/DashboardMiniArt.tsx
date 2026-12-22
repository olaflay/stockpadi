import Image from "next/image";
type DashboardMiniArtKind = "cash" | "box" | "people" | "warning" | "sale" | "restock" | "expense";
const assets: Record<DashboardMiniArtKind, string> = {
  cash: "cash", expense: "cash", box: "inventory", restock: "inventory", people: "customers", warning: "low-stock", sale: "receipt",
};
/** Bundled, optimized decorative art; never part of the product photo cache. */
export function DashboardMiniArt({ kind, className = "" }: { kind: DashboardMiniArtKind; className?: string }) {
  return <span className={`dashboard-art-glow absolute ${className}`}><Image src={`/illustrations/retail-${assets[kind]}.webp`} alt="" aria-hidden width={160} height={160} unoptimized className="h-full w-full object-contain opacity-85" /></span>;
}
