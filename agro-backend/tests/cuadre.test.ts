import { describe, expect, it } from 'vitest';
import {
  CuadreValidationError,
  aggregateCropSummary,
  calculateProductCuadre,
  calculateTankProductCuadre,
} from '../src/shared/cuadre.js';

describe('calculateProductCuadre', () => {
  it('calcula el ejemplo exacto: 7 envases de 500 ml a $20 c/u', () => {
    const result = calculateProductCuadre({
      mode: 'packages',
      variantSize: 500,
      unitPrice: 20,
      packagesUsed: 7,
    });

    expect(result).toEqual({
      variantSize: '500.0000',
      unitPrice: '20.00',
      packagesUsed: '7.000000',
      totalQuantity: '3500.0000',
      totalCost: '140.00',
      costPerUnit: '0.040000',
      costPerUnitDisplay: '0.0400',
      costPerThousandDisplay: '40.00',
    });
  });

  it('calcula correctamente por dosis parcial aplicada (250 ml de 500 ml a $20)', () => {
    const result = calculateProductCuadre({
      mode: 'dosage',
      variantSize: 500,
      unitPrice: 20,
      totalQuantity: 250,
    });

    expect(result.packagesUsed).toBe('0.500000');
    expect(result.totalQuantity).toBe('250.0000');
    expect(result.totalCost).toBe('10.00');
    expect(result.costPerUnit).toBe('0.040000');
    expect(result.costPerThousandDisplay).toBe('40.00');
  });

  it('calcula productos en polvo (gramos): 3 fundas de 1000 g a $15', () => {
    const result = calculateProductCuadre({
      mode: 'packages',
      variantSize: 1000,
      unitPrice: 15,
      packagesUsed: 3,
    });

    expect(result.totalQuantity).toBe('3000.0000');
    expect(result.totalCost).toBe('45.00');
    expect(result.costPerUnit).toBe('0.015000');
    expect(result.costPerUnitDisplay).toBe('0.0150');
    expect(result.costPerThousandDisplay).toBe('15.00');
  });

  it('rechaza valores inválidos (tamaño <= 0, dosis <= 0, precio < 0)', () => {
    expect(() =>
      calculateProductCuadre({
        mode: 'packages',
        variantSize: 0,
        unitPrice: 20,
        packagesUsed: 1,
      })
    ).toThrow(CuadreValidationError);

    expect(() =>
      calculateProductCuadre({
        mode: 'dosage',
        variantSize: 500,
        unitPrice: 20,
        totalQuantity: -10,
      })
    ).toThrow(CuadreValidationError);

    expect(() =>
      calculateProductCuadre({
        mode: 'packages',
        variantSize: 500,
        unitPrice: -5,
        packagesUsed: 2,
      })
    ).toThrow(CuadreValidationError);
  });
});

describe('calculateTankProductCuadre', () => {
  it('calcula desde dosis por tanque: 2 tanques × 200 ml/tanque de envase 1 LT a $10', () => {
    const res = calculateTankProductCuadre({
      inputMode: 'per_tank',
      tanksCount: 2,
      variantSize: 1000,
      unitPrice: 10,
      dosePerTank: 200,
    });

    expect(res.totalQuantity).toBe('400.0000');
    expect(res.dosePerTank).toBe('200.0000');
    expect(res.packagesUsed).toBe('0.400000');
    expect(res.totalCost).toBe('4.00');
    expect(res.costPerTank).toBe('2.00');
    expect(res.costPerUnitDisplay).toBe('0.0100');
    expect(res.costPerThousandDisplay).toBe('10.00');
  });

  it('calcula a la inversa desde total usado: 400 ml ÷ 2 tanques = 200 ml/tanque', () => {
    const res = calculateTankProductCuadre({
      inputMode: 'total',
      tanksCount: 2,
      variantSize: 1000,
      unitPrice: 10,
      totalQuantity: 400,
    });

    expect(res.dosePerTank).toBe('200.0000');
    expect(res.totalQuantity).toBe('400.0000');
    expect(res.totalCost).toBe('4.00');
    expect(res.costPerTank).toBe('2.00');
  });

  it('conserva fracciones pequeñas de envase en dosis mínimas sobre envases grandes', () => {
    const res = calculateTankProductCuadre({
      inputMode: 'per_tank',
      tanksCount: 2,
      variantSize: 20000,
      unitPrice: 144.21,
      dosePerTank: 0.3,
    });

    expect(res.totalQuantity).toBe('0.6000');
    expect(res.packagesUsed).toBe('0.000030');
    expect(Number(res.packagesUsed)).toBeGreaterThan(0);
  });
});

describe('aggregateCropSummary', () => {
  it('separa insumos vs otros gastos, agrupa categorías y calcula costo promedio ponderado', () => {
    const summary = aggregateCropSummary(
      [
        {
          entryType: 'product',
          productId: 'prod-1',
          productNameSnapshot: 'Glifopac',
          unitType: 'ml',
          category: 'herbicida',
          totalQuantity: '1000.0000',
          totalCost: '14.00',
        },
        {
          entryType: 'product',
          productId: 'prod-1',
          productNameSnapshot: 'Glifopac',
          unitType: 'ml',
          category: 'herbicida',
          totalQuantity: '500.0000',
          totalCost: '10.00',
        },
        {
          entryType: 'other_expense',
          productId: null,
          productNameSnapshot: null,
          unitType: null,
          totalQuantity: null,
          totalCost: '50.00',
        },
      ],
      { tanksTotal: 2 }
    );

    expect(summary.totalInvested).toBe('74.00');
    expect(summary.productsTotal).toBe('24.00');
    expect(summary.otherExpensesTotal).toBe('50.00');
    expect(summary.investmentCount).toBe(3);
    expect(summary.tanksTotal).toBe('2.00');
    expect(summary.avgCostPerTank).toBe('12.00');
    expect(summary.byCategory).toHaveLength(2);
    expect(summary.byProduct).toHaveLength(1);
    expect(summary.byProduct[0]).toMatchObject({
      productName: 'Glifopac',
      unitType: 'ml',
      applicationsCount: 2,
      totalQuantity: '1500.0000',
      totalQuantityInMajorUnit: '1.500',
      totalCost: '24.00',
      avgCostPerUnit: '0.016000',
      avgCostPerUnitDisplay: '0.0160',
      avgCostPerThousandDisplay: '16.00',
    });
  });

  it('soporta unidad de plántulas (u)', () => {
    const summary = aggregateCropSummary([
      {
        entryType: 'product',
        productId: 'plant-1',
        productNameSnapshot: 'PLANTAS MERIST.WILLIAMS',
        unitType: 'u',
        category: 'plantula',
        totalQuantity: '100.0000',
        totalCost: '89.00',
      },
    ]);

    expect(summary.byProduct[0]).toMatchObject({
      unitType: 'u',
      totalQuantityInMajorUnit: '100',
      avgCostPerUnitDisplay: '0.8900',
      avgCostPerThousandDisplay: '0.89',
    });
  });
});
