import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  formatMoney,
  getMajorUnitLabel,
  type CropSummaryResult,
} from '../lib/cuadre';
import {
  colors,
  fonts,
  getCategoryMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
} from '../theme/tokens';

interface CropStatsViewProps {
  summary: CropSummaryResult;
}

export function CropStatsView({ summary }: CropStatsViewProps) {
  const maxDateValue = Math.max(...summary.byDate.map((d) => d.totalCost), 1);

  if (summary.investmentCount === 0) {
    return (
      <View style={[styles.emptyCard, shadows.card]}>
        <Text style={styles.emptyTitle}>Sin datos aún.</Text>
        <Text style={styles.emptyText}>
          Registra fumigaciones por tanques, productos o gastos para ver tus estadísticas aquí.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, shadows.card]}>
          <Text style={styles.kpiLabel}>Inversión total</Text>
          <Text style={[styles.kpiValue, tabularNums]}>{formatMoney(summary.totalInvested)}</Text>
        </View>
        <View style={[styles.kpiCard, shadows.card]}>
          <Text style={styles.kpiLabel}>Tanques aplicados</Text>
          <Text style={[styles.kpiValue, tabularNums]}>
            {Number(summary.tanksTotal).toLocaleString('es-EC', { maximumFractionDigits: 2 })}
          </Text>
        </View>
        <View style={[styles.kpiCard, shadows.card]}>
          <Text style={styles.kpiLabel}>Prom. $/tanque</Text>
          <Text style={[styles.kpiValue, tabularNums]}>
            {summary.avgCostPerTank ? formatMoney(summary.avgCostPerTank) : '—'}
          </Text>
        </View>
        <View style={[styles.kpiCard, shadows.card]}>
          <Text style={styles.kpiLabel}>Registros</Text>
          <Text style={[styles.kpiValue, tabularNums]}>{summary.investmentCount}</Text>
        </View>
      </View>

      <View style={[styles.card, shadows.card]}>
        <Text style={styles.cardTitle}>Distribución por categoría</Text>

        <View style={styles.stackedBar}>
          {summary.byCategory.map((cat) => {
            const meta = getCategoryMeta(cat.category);
            return (
              <View
                key={cat.category}
                style={{
                  flex: Math.max(cat.percentage, 3),
                  backgroundColor: meta.color,
                  height: 10,
                }}
              />
            );
          })}
        </View>

        <View style={styles.legendList}>
          {summary.byCategory.map((cat) => {
            const meta = getCategoryMeta(cat.category);
            return (
              <View key={cat.category} style={styles.legendRow}>
                <View style={styles.legendLeft}>
                  <View style={[styles.dot, { backgroundColor: meta.color }]} />
                  <Text style={styles.legendLabel}>{meta.label}</Text>
                </View>
                <Text style={[styles.legendRight, tabularNums]}>
                  {formatMoney(cat.totalCost)} · {cat.percentage}%
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      {summary.byDate.length > 0 ? (
        <View style={[styles.card, shadows.card]}>
          <Text style={styles.cardTitle}>Gasto por fecha</Text>
          <View style={styles.barsRow}>
            {summary.byDate.map((pt) => {
              const heightPct = Math.max((pt.totalCost / maxDateValue) * 100, 8);
              return (
                <View key={pt.dateKey} style={styles.barCol}>
                  <Text style={[styles.barValue, tabularNums]}>${Math.round(pt.totalCost)}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { height: `${heightPct}%` }]} />
                  </View>
                  <Text style={styles.barLabel}>{pt.label}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {summary.byProduct.length > 0 ? (
        <View style={[styles.card, shadows.card]}>
          <Text style={styles.cardTitle}>Productos con mayor inversión</Text>
          {summary.byProduct.slice(0, 6).map((p) => {
            const major = getMajorUnitLabel(p.unitType);
            return (
              <View key={p.productKey} style={styles.productRow}>
                <View style={styles.productInfo}>
                  <Text style={styles.productName}>{p.productName}</Text>
                  <Text style={[styles.productMeta, tabularNums]}>
                    {p.totalQuantityInMajorUnit} {major} · Prom. ${p.avgCostPerThousandDisplay}/{major}
                  </Text>
                </View>
                <Text style={[styles.productTotal, tabularNums]}>
                  {formatMoney(p.totalCost)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 19 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kpiCard: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4,
  },
  kpiLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  kpiValue: { fontSize: 20, color: colors.text },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTitle: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  stackedBar: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
    gap: 2,
  },
  legendList: { gap: spacing.sm },
  legendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  legendLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.text },
  legendRight: { fontSize: 13, color: colors.textSecondary },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 132,
    gap: spacing.sm,
    paddingTop: 6,
  },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: 4 },
  barValue: { fontSize: 10, color: colors.textMuted },
  barTrack: {
    width: '100%',
    maxWidth: 32,
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
  },
  barLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted },
  productRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
    gap: spacing.sm,
  },
  productInfo: { flex: 1, gap: 2 },
  productName: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  productMeta: { fontSize: 11, color: colors.textMuted },
  productTotal: { fontSize: 14, color: colors.text },
});
