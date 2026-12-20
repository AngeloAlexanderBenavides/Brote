import { Decimal } from 'decimal.js';

export type UnitType = 'ml' | 'g' | 'u';

export type CuadreInput =
  | {
      mode: 'packages';
      variantSize: string | number;
      unitPrice: string | number;
      packagesUsed: string | number;
    }
  | {
      mode: 'dosage';
      variantSize: string | number;
      unitPrice: string | number;
      totalQuantity: string | number;
    };

export interface CuadreResult {
  variantSize: string;
  unitPrice: string;
  packagesUsed: string;
  totalQuantity: string;
  totalCost: string;
  costPerUnit: string;
  costPerUnitDisplay: string;
  costPerThousandDisplay: string;
}

export type TankCuadreInput =
  | {
      inputMode: 'per_tank';
      tanksCount: string | number;
      variantSize: string | number;
      unitPrice: string | number;
      dosePerTank: string | number;
    }
  | {
      inputMode: 'total';
      tanksCount: string | number;
      variantSize: string | number;
      unitPrice: string | number;
      totalQuantity: string | number;
    }
  | {
      inputMode: 'packages';
      tanksCount: string | number;
      variantSize: string | number;
      unitPrice: string | number;
      packagesUsed: string | number;
    };

export interface TankCuadreResult extends CuadreResult {
  tanksCount: string;
  dosePerTank: string;
  costPerTank: string;
}

export class CuadreValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CuadreValidationError';
  }
}

function toPositiveDecimal(value: string | number, fieldName: string): Decimal {
  const dec = new Decimal(value);
  if (!dec.isFinite() || dec.lte(0)) {
    throw new CuadreValidationError(`${fieldName} debe ser mayor a 0`);
  }
  return dec;
}

function toNonNegativeDecimal(value: string | number, fieldName: string): Decimal {
  const dec = new Decimal(value);
  if (!dec.isFinite() || dec.lt(0)) {
    throw new CuadreValidationError(`${fieldName} no puede ser negativo`);
  }
  return dec;
}

export function calculateProductCuadre(input: CuadreInput): CuadreResult {
  const variantSize = toPositiveDecimal(input.variantSize, 'variantSize');
  const unitPrice = toNonNegativeDecimal(input.unitPrice, 'unitPrice');

  let packagesUsed: Decimal;
  let totalQuantity: Decimal;

  if (input.mode === 'packages') {
    packagesUsed = toPositiveDecimal(input.packagesUsed, 'packagesUsed');
    totalQuantity = packagesUsed.mul(variantSize);
  } else {
    totalQuantity = toPositiveDecimal(input.totalQuantity, 'totalQuantity');
    packagesUsed = totalQuantity.div(variantSize);
  }

  const totalCost = packagesUsed.mul(unitPrice);
  const costPerUnit = totalCost.div(totalQuantity);
  const costPerThousand = costPerUnit.mul(1000);

  return {
    variantSize: variantSize.toFixed(4),
    unitPrice: unitPrice.toFixed(2),
    packagesUsed: packagesUsed.toFixed(6),
    totalQuantity: totalQuantity.toFixed(4),
    totalCost: totalCost.toFixed(2),
    costPerUnit: costPerUnit.toFixed(6),
    costPerUnitDisplay: costPerUnit.toFixed(4),
    costPerThousandDisplay: costPerThousand.toFixed(2),
  };
}

export function calculateTankProductCuadre(input: TankCuadreInput): TankCuadreResult {
  const tanksCount = toPositiveDecimal(input.tanksCount, 'tanksCount');
  const variantSize = toPositiveDecimal(input.variantSize, 'variantSize');
  const unitPrice = toNonNegativeDecimal(input.unitPrice, 'unitPrice');

  let dosePerTank: Decimal;
  let totalQuantity: Decimal;
  let packagesUsed: Decimal;

  if (input.inputMode === 'per_tank') {
    dosePerTank = toPositiveDecimal(input.dosePerTank, 'dosePerTank');
    totalQuantity = dosePerTank.mul(tanksCount);
    packagesUsed = totalQuantity.div(variantSize);
  } else if (input.inputMode === 'total') {
    totalQuantity = toPositiveDecimal(input.totalQuantity, 'totalQuantity');
    dosePerTank = totalQuantity.div(tanksCount);
    packagesUsed = totalQuantity.div(variantSize);
  } else {
    packagesUsed = toPositiveDecimal(input.packagesUsed, 'packagesUsed');
    totalQuantity = packagesUsed.mul(variantSize);
    dosePerTank = totalQuantity.div(tanksCount);
  }

  const totalCost = packagesUsed.mul(unitPrice);
  const costPerTank = totalCost.div(tanksCount);
  const costPerUnit = totalCost.div(totalQuantity);
  const costPerThousand = costPerUnit.mul(1000);

  return {
    tanksCount: tanksCount.toFixed(2),
    dosePerTank: dosePerTank.toFixed(4),
    variantSize: variantSize.toFixed(4),
    unitPrice: unitPrice.toFixed(2),
    packagesUsed: packagesUsed.toFixed(6),
    totalQuantity: totalQuantity.toFixed(4),
    totalCost: totalCost.toFixed(2),
    costPerTank: costPerTank.toFixed(2),
    costPerUnit: costPerUnit.toFixed(6),
    costPerUnitDisplay: costPerUnit.toFixed(4),
    costPerThousandDisplay: costPerThousand.toFixed(2),
  };
}

export interface InvestmentSummaryItemInput {
  entryType: string;
  productId: string | null;
  productNameSnapshot: string | null;
  unitType: string | null;
  category?: string | null;
  occurredAt?: string | null;
  totalQuantity: { toString(): string } | string | number | null;
  totalCost: { toString(): string } | string | number;
}

export interface ProductSummaryBreakdown {
  productKey: string;
  productId: string | null;
  productName: string;
  unitType: UnitType;
  applicationsCount: number;
  totalQuantity: string;
  totalQuantityInMajorUnit: string;
  totalCost: string;
  avgCostPerUnit: string;
  avgCostPerUnitDisplay: string;
  avgCostPerThousandDisplay: string;
}

export interface CategorySummaryBreakdown {
  category: string;
  totalCost: string;
  percentage: number;
  count: number;
}

export interface DateSummaryPoint {
  dateKey: string;
  label: string;
  totalCost: number;
}

export interface CropSummaryResult {
  totalInvested: string;
  productsTotal: string;
  otherExpensesTotal: string;
  investmentCount: number;
  tanksTotal: string;
  avgCostPerTank: string | null;
  byProduct: ProductSummaryBreakdown[];
  byCategory: CategorySummaryBreakdown[];
  byDate: DateSummaryPoint[];
}

export function aggregateCropSummary(
  items: InvestmentSummaryItemInput[],
  options?: {
    tanksTotal?: number | string;
    categoryByProductId?: Map<string, string>;
  }
): CropSummaryResult {
  let productsTotal = new Decimal(0);
  let otherExpensesTotal = new Decimal(0);

  const grouped = new Map<
    string,
    {
      productId: string | null;
      productName: string;
      unitType: UnitType;
      applicationsCount: number;
      totalQuantity: Decimal;
      totalCost: Decimal;
    }
  >();

  const categoryMap = new Map<string, { totalCost: Decimal; count: number }>();
  const dateMap = new Map<string, Decimal>();

  for (const item of items) {
    const cost = new Decimal(item.totalCost.toString());

    if (item.occurredAt) {
      const key = item.occurredAt.slice(0, 10);
      dateMap.set(key, (dateMap.get(key) ?? new Decimal(0)).plus(cost));
    }

    if (item.entryType === 'other_expense') {
      otherExpensesTotal = otherExpensesTotal.plus(cost);
      const cat = categoryMap.get('otros_gastos') ?? { totalCost: new Decimal(0), count: 0 };
      cat.totalCost = cat.totalCost.plus(cost);
      cat.count += 1;
      categoryMap.set('otros_gastos', cat);
      continue;
    }

    productsTotal = productsTotal.plus(cost);
    const resolvedCategory =
      item.category ??
      (item.productId ? options?.categoryByProductId?.get(item.productId) : null) ??
      'otro';
    const cat = categoryMap.get(resolvedCategory) ?? { totalCost: new Decimal(0), count: 0 };
    cat.totalCost = cat.totalCost.plus(cost);
    cat.count += 1;
    categoryMap.set(resolvedCategory, cat);

    const unitType: UnitType = item.unitType === 'g' ? 'g' : item.unitType === 'u' ? 'u' : 'ml';
    const productName = item.productNameSnapshot?.trim() || 'Producto sin nombre';
    const key = `${item.productId ?? productName.toLowerCase()}::${unitType}`;
    const qty = item.totalQuantity ? new Decimal(item.totalQuantity.toString()) : new Decimal(0);

    const existing = grouped.get(key);
    if (existing) {
      existing.applicationsCount += 1;
      existing.totalQuantity = existing.totalQuantity.plus(qty);
      existing.totalCost = existing.totalCost.plus(cost);
    } else {
      grouped.set(key, {
        productId: item.productId,
        productName,
        unitType,
        applicationsCount: 1,
        totalQuantity: qty,
        totalCost: cost,
      });
    }
  }

  const byProduct: ProductSummaryBreakdown[] = Array.from(grouped.entries()).map(([key, entry]) => {
    const avgCostPerUnit = entry.totalQuantity.gt(0)
      ? entry.totalCost.div(entry.totalQuantity)
      : new Decimal(0);
    const avgCostPerThousand =
      entry.unitType === 'u' ? avgCostPerUnit : avgCostPerUnit.mul(1000);

    return {
      productKey: key,
      productId: entry.productId,
      productName: entry.productName,
      unitType: entry.unitType,
      applicationsCount: entry.applicationsCount,
      totalQuantity: entry.totalQuantity.toFixed(4),
      totalQuantityInMajorUnit:
        entry.unitType === 'u'
          ? entry.totalQuantity.toFixed(0)
          : entry.totalQuantity.div(1000).toFixed(3),
      totalCost: entry.totalCost.toFixed(2),
      avgCostPerUnit: avgCostPerUnit.toFixed(6),
      avgCostPerUnitDisplay: avgCostPerUnit.toFixed(4),
      avgCostPerThousandDisplay: avgCostPerThousand.toFixed(2),
    };
  });

  const totalInvested = productsTotal.plus(otherExpensesTotal);
  const byCategory: CategorySummaryBreakdown[] = Array.from(categoryMap.entries())
    .map(([category, val]) => ({
      category,
      totalCost: val.totalCost.toFixed(2),
      percentage: totalInvested.gt(0) ? Number(val.totalCost.div(totalInvested).mul(100).toFixed(1)) : 0,
      count: val.count,
    }))
    .sort((a, b) => Number(b.totalCost) - Number(a.totalCost));

  const byDate: DateSummaryPoint[] = Array.from(dateMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([dateKey, total]) => {
      const [, mm, dd] = dateKey.split('-');
      return {
        dateKey,
        label: `${dd}/${mm}`,
        totalCost: Number(total.toFixed(2)),
      };
    });

  const tanksTotal = new Decimal(options?.tanksTotal ?? 0);
  const avgCostPerTank = tanksTotal.gt(0) ? productsTotal.div(tanksTotal).toFixed(2) : null;

  return {
    totalInvested: totalInvested.toFixed(2),
    productsTotal: productsTotal.toFixed(2),
    otherExpensesTotal: otherExpensesTotal.toFixed(2),
    investmentCount: items.length,
    tanksTotal: tanksTotal.toFixed(2),
    avgCostPerTank,
    byProduct: byProduct.sort((a, b) => Number(b.totalCost) - Number(a.totalCost)),
    byCategory,
    byDate,
  };
}

export function normalizeDecimalInput(raw: string): string {
  return raw.trim().replace(',', '.');
}

export function formatMoney(value: string | number): string {
  const num = new Decimal(value || 0);
  return `$${num.toFixed(2)}`;
}

export function getMajorUnitLabel(unitType: UnitType): string {
  if (unitType === 'ml') return 'L';
  if (unitType === 'g') return 'kg';
  return 'u';
}

export function formatSmartQuantity(value: string | number, unitType: UnitType): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return `0 ${unitType}`;
  if (unitType === 'ml' && n >= 1000) {
    return `${(n / 1000).toLocaleString('es-EC', { maximumFractionDigits: 2 })} L`;
  }
  if (unitType === 'g' && n >= 1000) {
    return `${(n / 1000).toLocaleString('es-EC', { maximumFractionDigits: 2 })} kg`;
  }
  return `${n.toLocaleString('es-EC', { maximumFractionDigits: 2 })} ${unitType}`;
}

export interface PackageBreakdownResult {
  packagesHeadline: string;
  equationLine: string;
  exactPackages: number;
  buyPackages: number;
  sizeLabel: string;
}

export function formatPackageBreakdown(params: {
  packagesUsed: string | number;
  variantLabel?: string | null;
  variantSize: string | number;
  unitType: UnitType;
  dosePerTank?: string | number | null;
  tanksCount?: string | number | null;
  totalQuantity: string | number;
  isPerTank: boolean;
}): PackageBreakdownResult {
  const sizeNum = Number(params.variantSize);
  const fallbackSize =
    Number.isFinite(sizeNum) && sizeNum > 0
      ? formatSmartQuantity(sizeNum, params.unitType)
      : params.unitType;

  const rawLabel = params.variantLabel?.trim() ?? '';
  const cleanedLabel = rawLabel
    .replace(/^(envase|funda|frasco|botella|gal[oó]n|saco|unidad|presentaci[oó]n)\s+/i, '')
    .trim();
  const sizeLabel = cleanedLabel || fallbackSize;

  const exactRaw = Number(params.packagesUsed);
  const exact = Number.isFinite(exactRaw) && exactRaw >= 0 ? exactRaw : 0;
  const rounded = Math.round(exact);
  const isAlmostWhole = Math.abs(exact - rounded) < 0.015 && rounded >= 1;
  const buyPackages = exact <= 0 ? 0 : isAlmostWhole ? rounded : Math.max(1, Math.ceil(exact));

  let packagesHeadline: string;
  if (buyPackages === 0) {
    packagesHeadline = `0 envases de ${sizeLabel}`;
  } else if (isAlmostWhole) {
    packagesHeadline = `${rounded} ${rounded === 1 ? 'envase' : 'envases'} de ${sizeLabel}`;
  } else {
    const exactLabel = exact.toLocaleString('es-EC', { maximumFractionDigits: 2 });
    packagesHeadline = `${buyPackages} ${buyPackages === 1 ? 'envase' : 'envases'} de ${sizeLabel} (usas ${exactLabel})`;
  }

  const tanksNum = Number(params.tanksCount ?? 0);
  const doseNum = Number(params.dosePerTank ?? 0);
  let equationLine: string;
  if (params.isPerTank && Number.isFinite(tanksNum) && tanksNum > 0 && doseNum > 0) {
    const tanksStr = tanksNum.toLocaleString('es-EC', { maximumFractionDigits: 1 });
    equationLine = `${formatSmartQuantity(doseNum, params.unitType)}/tanque × ${tanksStr} ${tanksNum === 1 ? 'tanque' : 'tanques'} = ${formatSmartQuantity(params.totalQuantity, params.unitType)} total`;
  } else {
    equationLine = `Compra individual · ${formatSmartQuantity(params.totalQuantity, params.unitType)} en total`;
  }

  return {
    packagesHeadline,
    equationLine,
    exactPackages: exact,
    buyPackages,
    sizeLabel,
  };
}

export interface VariantCandidate {
  id: string;
  label: string;
  sizeValue: string | number;
  unitType?: string | null;
  pvpPrice?: string | number | null;
  netPrice?: string | number | null;
  referencePrice?: string | number | null;
}

export interface BetterPresentationSuggestion {
  altVariantId: string;
  altVariantLabel: string;
  altVariantSize: number;
  altUnitPrice: number;
  altPackagesHeadline: string;
  altBuyPackages: number;
  savings: number;
}

export function findBetterPresentationOption(params: {
  currentVariantId?: string | null;
  currentVariantSize: number;
  currentUnitPrice: number;
  totalQuantity: number;
  unitType: UnitType;
  priceTier?: 'pvp' | 'net';
  variants: VariantCandidate[];
}): BetterPresentationSuggestion | null {
  const {
    currentVariantId,
    currentVariantSize,
    currentUnitPrice,
    totalQuantity,
    unitType,
    priceTier = 'pvp',
    variants,
  } = params;

  if (
    !Number.isFinite(currentVariantSize) ||
    currentVariantSize <= 0 ||
    !Number.isFinite(totalQuantity) ||
    totalQuantity <= 0 ||
    variants.length < 2
  ) {
    return null;
  }

  const currentExact = totalQuantity / currentVariantSize;
  const currentRounded = Math.round(currentExact);
  const currentAlmostWhole = Math.abs(currentExact - currentRounded) < 0.015 && currentRounded >= 1;
  const currentBuy = currentAlmostWhole ? currentRounded : Math.max(1, Math.ceil(currentExact));

  // Solo sugerir alternativa si actualmente toca comprar 2 o más envases
  if (currentBuy < 2) return null;

  const currentTotalCost = currentBuy * Math.max(0, currentUnitPrice);

  let best: (BetterPresentationSuggestion & { score: number }) | null = null;

  for (const v of variants) {
    if (currentVariantId && v.id === currentVariantId) continue;
    if (v.unitType && v.unitType !== unitType) continue;

    const size = Number(v.sizeValue);
    if (!Number.isFinite(size) || size <= currentVariantSize * 1.05) continue;

    const rawPrice =
      priceTier === 'net'
        ? v.netPrice ?? v.pvpPrice ?? v.referencePrice
        : v.pvpPrice ?? v.netPrice ?? v.referencePrice;
    const price = Number(rawPrice ?? NaN);
    if (!Number.isFinite(price) || price < 0) continue;

    const exact = totalQuantity / size;
    const rounded = Math.round(exact);
    const almostWhole = Math.abs(exact - rounded) < 0.015 && rounded >= 1;
    const buy = almostWhole ? rounded : Math.max(1, Math.ceil(exact));

    if (buy >= currentBuy) continue;

    // Evitar sugerir galones enormes cuando un envase intermedio ya cubre la mezcla
    const wasteRatio = (buy * size) / totalQuantity;
    const altCost = buy * price;
    const savings = currentTotalCost - altCost;

    const breakdown = formatPackageBreakdown({
      packagesUsed: exact,
      variantLabel: v.label,
      variantSize: size,
      unitType,
      totalQuantity,
      isPerTank: false,
    });

    // Prioriza menos envases y menor desperdicio (envase más ajustado que cubra la cantidad)
    const score = buy * 100 + wasteRatio * 10 - (savings > 0 ? Math.min(savings / 10, 8) : 0);

    if (!best || score < best.score) {
      best = {
        altVariantId: v.id,
        altVariantLabel: v.label,
        altVariantSize: size,
        altUnitPrice: price,
        altPackagesHeadline: breakdown.packagesHeadline,
        altBuyPackages: buy,
        savings: savings > 0.05 ? Number(savings.toFixed(2)) : 0,
        score,
      };
    }
  }

  if (!best) return null;
  const { score: _ignored, ...suggestion } = best;
  void _ignored;
  return suggestion;
}

export const CATEGORY_LABELS: Record<string, string> = {
  herbicida: 'Herbicida',
  insecticida: 'Insecticida',
  fungicida: 'Fungicida',
  coadyuvante: 'Fijador / Cera',
  fertilizante: 'Foliar / Bioestim.',
  nematicida: 'Nematicida',
  biologico: 'Biológico',
  metalosato: 'Metalosato',
  plantula: 'Plántula',
  otros_gastos: 'Otros gastos',
  otro: 'Otro',
};

export const PROJECT_TYPE_LABELS: Record<string, string> = {
  siembra: 'Siembra',
  lote: 'Lote / Finca',
  invernadero: 'Invernadero',
  proyecto: 'Proyecto',
  otro: 'Otro',
};
