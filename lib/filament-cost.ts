import type { JobMaterial } from "@/lib/creality/types";
import type { FilamentPrices } from "@/lib/settings/types";

export const EMPTY_FILAMENT_PRICES: FilamentPrices = { byType: {}, byName: {} };

/** Price per kg for a material: its profile's own price, else its type's. */
export function pricePerKg(
  material: Pick<JobMaterial, "name" | "type">,
  prices: FilamentPrices,
): number | null {
  return (
    prices.byName[material.name] ??
    (material.type != null ? prices.byType[material.type] : undefined) ??
    null
  );
}

export interface CostEstimate {
  /** Cost of the materials that have a price. */
  cost: number;
  /** Materials with no price, left out of cost. */
  unpriced: string[];
}

/**
 * Estimated cost of filament used. Null when nothing could be priced, so a
 * row with no price set reads as unknown rather than free.
 */
export function estimateFilamentCost(
  materials: Pick<JobMaterial, "name" | "type" | "grams">[],
  prices: FilamentPrices,
): CostEstimate | null {
  let cost = 0;
  let priced = 0;
  const unpriced: string[] = [];

  for (const material of materials) {
    const price = pricePerKg(material, prices);
    if (price == null || material.grams == null) {
      unpriced.push(material.name);
      continue;
    }
    cost += (material.grams / 1000) * price;
    priced++;
  }

  return priced > 0 ? { cost, unpriced } : null;
}

const currencyFormat = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCost(cost: number): string {
  return `$${currencyFormat.format(cost)}`;
}
