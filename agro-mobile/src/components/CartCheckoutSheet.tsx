import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Decimal } from 'decimal.js';
import {
  calculateTankProductCuadre,
  formatMoney,
  formatPackageBreakdown,
  normalizeDecimalInput,
  type UnitType,
} from '../lib/cuadre';
import { ResponsiveFrame, useResponsive } from '../theme/responsive';
import { colors, fonts, radii, shadows, spacing, tabularNums } from '../theme/tokens';
import { SlidingSegmentedControl } from './Motion';
import type { CartItemDraft } from './QuickAddProductSheet';

interface CartCheckoutSheetProps {
  visible: boolean;
  items: CartItemDraft[];
  useTanks: boolean;
  tanksCount: string;
  tankCapacity: string;
  appTitle: string;
  notes: string;
  error: string | null;
  onChangeUseTanks: (next: boolean) => void;
  onChangeTanksCount: (next: string) => void;
  onChangeTankCapacity: (next: string) => void;
  onChangeTitle: (next: string) => void;
  onChangeNotes: (next: string) => void;
  onEditItem: (item: CartItemDraft) => void;
  onRemoveItem: (localKey: string) => void;
  onClose: () => void;
  onConfirmSave: () => void;
  onShareRecipe?: () => void;
  sharing?: boolean;
}

export function CartCheckoutSheet({
  visible,
  items,
  useTanks,
  tanksCount,
  tankCapacity,
  appTitle,
  notes,
  error,
  onChangeUseTanks,
  onChangeTanksCount,
  onChangeTankCapacity,
  onChangeTitle,
  onChangeNotes,
  onEditItem,
  onRemoveItem,
  onClose,
  onConfirmSave,
  onShareRecipe,
  sharing = false,
}: CartCheckoutSheetProps) {
  const { modalBottomSafe } = useResponsive();
  const [showDetails, setShowDetails] = useState(false);

  const safeTanks = useMemo(() => {
    const n = Number(normalizeDecimalInput(tanksCount));
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [tanksCount]);

  const computed = useMemo(() => {
    let total = new Decimal(0);
    const rows = items.map((item) => {
      try {
        const res = calculateTankProductCuadre(
          item.inputMode === 'per_tank'
            ? {
                inputMode: 'per_tank',
                tanksCount: useTanks ? safeTanks : 1,
                variantSize: item.variantSize,
                unitPrice: item.unitPrice,
                dosePerTank: item.value,
              }
            : item.inputMode === 'packages'
              ? {
                  inputMode: 'packages',
                  tanksCount: useTanks ? safeTanks : 1,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  packagesUsed: item.value,
                }
              : {
                  inputMode: 'total',
                  tanksCount: useTanks ? safeTanks : 1,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  totalQuantity: item.value,
                }
        );
        total = total.plus(new Decimal(res.totalCost));
        const breakdown = formatPackageBreakdown({
          packagesUsed: res.packagesUsed,
          variantLabel: item.variantLabel,
          variantSize: item.variantSize,
          unitType: item.unitType,
          dosePerTank: res.dosePerTank,
          tanksCount: useTanks ? safeTanks : 1,
          totalQuantity: res.totalQuantity,
          isPerTank: useTanks,
        });
        return {
          item,
          subtotal: res.totalCost,
          packagesHeadline: breakdown.packagesHeadline,
          equationLine: breakdown.equationLine,
        };
      } catch {
        return {
          item,
          subtotal: '0.00',
          packagesHeadline: item.variantLabel,
          equationLine: formatDoseSummary(item),
        };
      }
    });

    const perTank = useTanks ? total.div(new Decimal(safeTanks)).toFixed(2) : null;
    return { rows, grandTotal: total.toFixed(2), perTank };
  }, [items, useTanks, safeTanks]);

  const stepTanks = (delta: -1 | 1) => {
    const next = Math.max(1, Math.round((safeTanks + delta) * 10) / 10);
    onChangeTanksCount(String(next));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: modalBottomSafe + spacing.sm }]}>
          <View style={styles.grabHandle} />
          <ResponsiveFrame style={styles.inner}>
            <View style={styles.header}>
              <Text style={styles.title}>{useTanks ? 'Tu mezcla' : 'Tu compra'}</Text>
              <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Cerrar">
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Mode switch: Por tanques vs Sin tanques */}
              <SlidingSegmentedControl<'tanks' | 'loose'>
                options={[
                  { key: 'tanks', label: 'Por tanques' },
                  { key: 'loose', label: 'Compra suelta' },
                ]}
                value={useTanks ? 'tanks' : 'loose'}
                onChange={(next) => onChangeUseTanks(next === 'tanks')}
              />

              {/* Simple Tank Stepper */}
              {useTanks ? (
                <View style={styles.tankCard}>
                  <View style={styles.tankRow}>
                    <View style={styles.tankLabelCol}>
                      <Text style={styles.tankTitle}>Número de tanques</Text>
                      <Pressable
                        onPress={() =>
                          onChangeTankCapacity(tankCapacity === '20' ? '200' : '20')
                        }
                        hitSlop={6}
                      >
                        <Text style={styles.capToggle}>
                          {tankCapacity === '20' ? '20 L (Mochila)' : '200 L (Caneca)'} ·{' '}
                          <Text style={styles.capAction}>Cambiar</Text>
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.tankStepper}>
                      <Pressable style={styles.stepCircle} onPress={() => stepTanks(-1)}>
                        <Ionicons name="remove" size={18} color={colors.text} />
                      </Pressable>
                      <TextInput
                        style={[styles.tankValue, tabularNums]}
                        keyboardType="decimal-pad"
                        value={tanksCount}
                        onChangeText={onChangeTanksCount}
                      />
                      <Pressable style={styles.stepCircle} onPress={() => stepTanks(1)}>
                        <Ionicons name="add" size={18} color={colors.text} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : null}

              {/* Clean Receipt List */}
              <View style={styles.receiptCard}>
                {computed.rows.map(
                  ({ item, subtotal, packagesHeadline, equationLine }, idx) => (
                    <View
                      key={item.localKey}
                      style={[
                        styles.receiptRow,
                        idx > 0 && styles.receiptBorder,
                      ]}
                    >
                      <Pressable
                        style={styles.receiptInfo}
                        onPress={() => {
                          onClose();
                          onEditItem(item);
                        }}
                      >
                        <Text style={styles.itemName} numberOfLines={1}>
                          {item.productName}
                        </Text>
                        <View style={styles.pkgPill}>
                          <Text style={styles.pkgPillText}>{packagesHeadline}</Text>
                        </View>
                        <Text style={[styles.itemMeta, tabularNums]}>{equationLine}</Text>
                      </Pressable>
                      <View style={styles.receiptRight}>
                        <Text style={[styles.itemSubtotal, tabularNums]}>
                          {formatMoney(subtotal)}
                        </Text>
                        <Pressable
                          onPress={() => onRemoveItem(item.localKey)}
                          hitSlop={8}
                          accessibilityLabel={`Quitar ${item.productName}`}
                        >
                          <Ionicons name="trash-outline" size={16} color={colors.danger} />
                        </Pressable>
                      </View>
                    </View>
                  )
                )}

                {computed.perTank ? (
                  <View style={styles.avgRow}>
                    <Text style={styles.avgLabel}>Promedio por tanque</Text>
                    <Text style={[styles.avgValue, tabularNums]}>
                      {formatMoney(computed.perTank)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Collapsible optional title/note */}
              <Pressable
                style={styles.detailsLink}
                onPress={() => setShowDetails((prev) => !prev)}
              >
                <Ionicons
                  name={showDetails ? 'chevron-up' : 'add-circle-outline'}
                  size={16}
                  color={colors.primary}
                />
                <Text style={styles.detailsLinkText}>
                  {showDetails ? 'Ocultar detalles' : 'Agregar nombre o nota (opcional)'}
                </Text>
              </Pressable>

              {showDetails ? (
                <View style={styles.detailsBox}>
                  {useTanks ? (
                    <TextInput
                      style={styles.input}
                      placeholder="Nombre (ej. Fumigación semana 3)"
                      placeholderTextColor={colors.textMuted}
                      value={appTitle}
                      onChangeText={onChangeTitle}
                    />
                  ) : null}
                  <TextInput
                    style={[styles.input, styles.notesInput]}
                    multiline
                    placeholder="Notas de campo…"
                    placeholderTextColor={colors.textMuted}
                    value={notes}
                    onChangeText={onChangeNotes}
                  />
                </View>
              ) : null}

              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </ScrollView>

            <View style={styles.footer}>
              <View style={styles.footerRow}>
                {useTanks && onShareRecipe ? (
                  <Pressable
                    style={styles.shareBtn}
                    onPress={onShareRecipe}
                    disabled={sharing || items.length === 0}
                    accessibilityLabel="Compartir lista"
                  >
                    <Ionicons name="share-outline" size={19} color={colors.primary} />
                  </Pressable>
                ) : null}
                <Pressable
                  style={[styles.saveBtn, styles.saveBtnFlex, shadows.floating]}
                  onPress={onConfirmSave}
                >
                  <Ionicons name="checkmark" size={19} color={colors.surface} />
                  <Text style={styles.saveBtnText}>
                    {useTanks ? 'Guardar fumigación' : 'Guardar compra'} ·{' '}
                    {formatMoney(computed.grandTotal)}
                  </Text>
                </Pressable>
              </View>
            </View>
          </ResponsiveFrame>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function formatSmartQty(val: string | number, unitType: UnitType): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return `0 ${unitType}`;
  if (unitType === 'ml' && n >= 1000) {
    return `${(n / 1000).toLocaleString('es-EC', { maximumFractionDigits: 2 })} L`;
  }
  if (unitType === 'g' && n >= 1000) {
    return `${(n / 1000).toLocaleString('es-EC', { maximumFractionDigits: 2 })} kg`;
  }
  return `${n.toLocaleString('es-EC', { maximumFractionDigits: 2 })} ${unitType}`;
}

function formatDoseSummary(item: CartItemDraft): string {
  if (item.inputMode === 'packages') {
    const n = Number(item.value);
    return `${item.value} ${n === 1 ? 'envase' : 'envases'}`;
  }
  if (item.inputMode === 'total') {
    return `${item.value} ${item.unitType} total`;
  }
  return `${item.value} ${item.unitType}/tanque`;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(17, 21, 19, 0.45)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: '88%',
    paddingTop: spacing.sm,
  },
  grabHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.xs,
  },
  inner: { maxHeight: '100%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.serif, fontSize: 30, color: colors.text },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: { backgroundColor: colors.card },
  modeBtnText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textMuted },
  modeBtnTextActive: { fontFamily: fonts.sansBold, color: colors.text },
  tankCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  tankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  tankLabelCol: { flex: 1, minWidth: 0 },
  tankTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  capToggle: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  capAction: { fontFamily: fonts.sansBold, color: colors.primary },
  tankStepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 },
  stepCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tankValue: {
    width: 50,
    minWidth: 50,
    maxWidth: 58,
    height: 40,
    fontSize: 18,
    color: colors.text,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  receiptCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  receiptBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  receiptInfo: { flex: 1, minWidth: 0, gap: 4 },
  itemName: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  pkgPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pkgPillText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  itemMeta: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted },
  receiptRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemSubtotal: { fontSize: 14, color: colors.text },
  avgRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.accentBorder,
  },
  avgLabel: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  avgValue: { fontSize: 14, color: colors.primary },
  detailsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  detailsLinkText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  detailsBox: { gap: spacing.sm },
  input: {
    fontFamily: fonts.sans,
    minHeight: 46,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  notesInput: { minHeight: 68, paddingTop: spacing.sm, textAlignVertical: 'top' },
  errorText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.danger },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  shareBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  saveBtnFlex: { flex: 1 },
  saveBtnText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.surface },
});
