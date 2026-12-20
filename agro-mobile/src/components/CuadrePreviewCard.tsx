import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getMajorUnitLabel, type CuadreResult, type UnitType } from '../lib/cuadre';
import { colors, fonts, radii, shadows, spacing, tabularNums } from '../theme/tokens';

interface CuadrePreviewCardProps {
  cuadre: CuadreResult | null;
  unitType: UnitType;
  errorMessage?: string | null;
}

export function CuadrePreviewCard({ cuadre, unitType, errorMessage }: CuadrePreviewCardProps) {
  const majorUnit = getMajorUnitLabel(unitType);

  if (errorMessage) {
    return (
      <View style={[styles.card, styles.cardError]}>
        <Text style={styles.titleError}>Revisa los datos del cuadre</Text>
        <Text style={styles.subtitleError}>{errorMessage}</Text>
      </View>
    );
  }

  if (!cuadre) {
    return (
      <View style={[styles.card, styles.cardEmpty]}>
        <Text style={styles.titleEmpty}>Cuadre en vivo</Text>
        <Text style={styles.subtitleEmpty}>
          Completa el tamaño ({unitType}), precio y cantidad para calcular $/{unitType}
          {unitType !== 'u' ? ` y $/${majorUnit}` : ''}.
        </Text>
      </View>
    );
  }

  const totalQtyNum = Number(cuadre.totalQuantity);
  const majorQty = unitType === 'u' ? totalQtyNum.toFixed(0) : (totalQtyNum / 1000).toFixed(2);
  const packagesNum = Number(cuadre.packagesUsed);
  const costPerMajor =
    unitType === 'u' ? cuadre.costPerUnitDisplay : cuadre.costPerThousandDisplay;

  return (
    <View style={[styles.card, shadows.hero]}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Cuadre en vivo</Text>
        <Text style={[styles.totalCost, tabularNums]}>${cuadre.totalCost}</Text>
      </View>

      <View style={styles.grid}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Precio por {unitType}</Text>
          <Text style={[styles.metricValueHighlight, tabularNums]}>
            ${cuadre.costPerUnitDisplay}/{unitType}
          </Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>
            {unitType === 'u' ? 'Precio unitario' : `Equivalente por ${majorUnit}`}
          </Text>
          <Text style={[styles.metricValue, tabularNums]}>
            ${costPerMajor}/{majorUnit}
          </Text>
        </View>
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.footerText, tabularNums]}>
          Total: {totalQtyNum.toLocaleString('es-EC', { maximumFractionDigits: 2 })} {unitType}
          {unitType !== 'u' ? ` (${majorQty} ${majorUnit})` : ''}
        </Text>
        <Text style={[styles.footerText, tabularNums]}>
          Envases: {packagesNum.toLocaleString('es-EC', { maximumFractionDigits: 3 })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.text,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardEmpty: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardError: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.sansBold,
    color: 'rgba(243,241,235,0.65)',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  totalCost: { color: colors.surface, fontSize: 28 },
  grid: { flexDirection: 'row', gap: spacing.sm },
  metricBox: {
    flex: 1,
    backgroundColor: 'rgba(243,241,235,0.09)',
    borderRadius: radii.md,
    padding: spacing.md,
  },
  metricLabel: {
    fontFamily: fonts.sans,
    color: 'rgba(243,241,235,0.65)',
    fontSize: 11,
    marginBottom: 4,
  },
  metricValueHighlight: { color: colors.surface, fontSize: 16 },
  metricValue: { color: colors.surface, fontSize: 15 },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  footerText: { color: 'rgba(243,241,235,0.7)', fontSize: 11 },
  titleEmpty: { fontFamily: fonts.sansBold, color: colors.text, fontSize: 14 },
  subtitleEmpty: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  titleError: { fontFamily: fonts.sansBold, color: colors.danger, fontSize: 14 },
  subtitleError: { fontFamily: fonts.sans, color: colors.danger, fontSize: 13 },
});
