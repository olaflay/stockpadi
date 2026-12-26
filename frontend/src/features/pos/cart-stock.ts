import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";

export interface CartStockDemand {
  effectiveLines: CartLine[];
  invalidUnitLines: CartLine[];
  requestedByProduct: Map<string, number>;
}

export function resolveCartStockDemand(
  lines: CartLine[],
  products: Product[]
): CartStockDemand {
  const productsById = new Map(products.map((product) => [product.id, product]));
  const effectiveLines: CartLine[] = [];
  const invalidUnitLines: CartLine[] = [];

  for (const line of lines) {
    const product = productsById.get(line.productId);
    const conversionFactor = product
      ? getProductUnitConversionFactor(product, line.unitLabel)
      : null;
    if (conversionFactor === null) {
      invalidUnitLines.push(line);
      continue;
    }

    const effectiveLine = { ...line, conversionFactor };
    effectiveLines.push(effectiveLine);
  }

  return {
    effectiveLines,
    invalidUnitLines,
    requestedByProduct: aggregateCartBaseUnitDemand(effectiveLines),
  };
}

export function aggregateCartBaseUnitDemand(
  lines: CartLine[]
): Map<string, number> {
  const requestedByProduct = new Map<string, number>();
  for (const line of lines) {
    requestedByProduct.set(
      line.productId,
      (requestedByProduct.get(line.productId) ?? 0) +
        line.quantity * line.conversionFactor
    );
  }
  return requestedByProduct;
}

export function getProductUnitConversionFactor(
  product: Product,
  unitLabel: string
): number | null {
  const altUnitLabel = product.altUnitLabel?.trim();
  if (altUnitLabel && altUnitLabel.toLowerCase() === product.unitLabel.trim().toLowerCase()) return null;
  if (unitLabel === product.unitLabel) return 1;
  if (
    unitLabel === product.altUnitLabel &&
    typeof product.altUnitConversionFactor === "number" &&
    Number.isFinite(product.altUnitConversionFactor) &&
    Number.isInteger(product.altUnitConversionFactor) &&
    product.altUnitConversionFactor > 0
  ) {
    return product.altUnitConversionFactor;
  }
  return null;
}

export function getCartStockShortages(
  requestedByProduct: Map<string, number>,
  stockByProduct: Record<string, number>
): Array<{ productId: string; available: number; requested: number }> {
  return [...requestedByProduct.entries()]
    .flatMap(([productId, requested]) => {
      const available = stockByProduct[productId];
      return available !== undefined && requested > available
        ? [{ productId, available, requested }]
        : [];
    });
}
