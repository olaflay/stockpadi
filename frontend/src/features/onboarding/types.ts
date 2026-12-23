export type OnboardingStep = "welcome" | "preview" | "first_product";

export interface FirstProductDraft {
  name: string;
  costPrice: number | "";
  sellPrice: number | "";
  openingStock: number | "";
  unitLabel: string;
  lowStockThreshold: number;
}

export interface OnboardingState {
  businessName: string;
  businessTypeId: string;
  firstProduct: FirstProductDraft;
}
