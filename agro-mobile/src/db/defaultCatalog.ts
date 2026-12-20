import lpCatalogJson from './lpAgricolaCatalog.json';

export interface DefaultCatalogVariant {
  id: string;
  sku: string | null;
  label: string;
  unitType: 'ml' | 'g' | 'u';
  sizeValue: string;
  pvpPrice: string | null;
  netPrice: string | null;
  referencePrice: string | null;
}

export interface DefaultCatalogProduct {
  id: string;
  name: string;
  category: string;
  unitType: 'ml' | 'g' | 'u';
  activeIngredient: string | null;
  recommendedDose: string | null;
  variants: DefaultCatalogVariant[];
}

export const LP_AGRICOLA_CATALOG = lpCatalogJson as DefaultCatalogProduct[];
