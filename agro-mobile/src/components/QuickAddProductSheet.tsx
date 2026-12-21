import React, { useEffect, useMemo, useState } from 'react';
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
import type { ProductVariantRow, ProductWithVariants } from '../db/repositories';
import {
  calculateTankProductCuadre,
  findBetterPresentationOption,
  formatMoney,
  getMajorUnitLabel,
  normalizeDecimalInput,
  type UnitType,
} from '../lib/cuadre';
import { ResponsiveFrame, useResponsive } from '../theme/responsive';
import {
  colors,
  fonts,
  getCategoryMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
} from '../theme/tokens';

export interface CartItemDraft {
  localKey: string;
  productId: string | null;
  productVariantId: string | null;
  productName: string;
  variantLabel: string;
  unitType: UnitType;
  variantSize: string;
  pvpPrice: string | null;
  netPrice: string | null;
  unitPrice: string;
  inputMode: 'per_tank' | 'total' | 'packages';
  value: string;
  recommendedDose: string | null;
}

interface QuickAddProductSheetProps {
  visible: boolean;
  product: ProductWithVariants | null;
  useTanks?: boolean;
  tanksCount: number;
  defaultPriceTier: 'pvp' | 'net';
  initialDraft?: CartItemDraft | null;
  isEditingCartItem?: boolean;
  onClose: () => void;
  onConfirm: (draft: CartItemDraft) => void;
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

function getTierPrice(v: ProductVariantRow, tier: 'pvp' | 'net'): string {
  const raw =
    tier === 'net'
      ? v.netPrice ?? v.pvpPrice ?? v.referencePrice
      : v.pvpPrice ?? v.netPrice ?? v.referencePrice;
  if (!raw) return '';
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : '';
}

function getPresetAmounts(mode: 'per_tank' | 'total' | 'packages', unitType: UnitType): string[] {
  if (mode === 'packages') return ['0.5', '1', '2', '3', '5'];
  if (unitType === 'u') return ['1', '2', '5', '10'];
  return ['100', '200', '250', '500', '1000'];
}

function getDefaultAmount(mode: 'per_tank' | 'total' | 'packages', unitType: UnitType): string {
  if (mode === 'packages' || unitType === 'u') return '1';
  return '200';
}

export function QuickAddProductSheet({
  visible,
  product,
  useTanks = true,
  tanksCount,
  defaultPriceTier,
  initialDraft = null,
  isEditingCartItem = false,
  onClose,
  onConfirm,
}: QuickAddProductSheetProps) {
  const { modalBottomSafe } = useResponsive();
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [priceTier, setPriceTier] = useState<'pvp' | 'net'>(defaultPriceTier);
  const [unitPrice, setUnitPrice] = useState('');
  const [showPriceEditor, setShowPriceEditor] = useState(false);
  const [inputMode, setInputMode] = useState<'per_tank' | 'total' | 'packages'>('per_tank');
  const [value, setValue] = useState('200');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !product) return;
    setError(null);
    setShowPriceEditor(false);
    setPriceTier(defaultPriceTier);

    const matchedVariant =
      (initialDraft?.productVariantId
        ? product.variants.find((v) => v.id === initialDraft.productVariantId)
        : undefined) ?? product.variants[0];

    const uType: UnitType =
      matchedVariant?.unitType === 'g' || matchedVariant?.unitType === 'u'
        ? matchedVariant.unitType
        : product.unitType === 'g' || product.unitType === 'u'
          ? product.unitType
          : 'ml';

    setSelectedVariantId(matchedVariant?.id ?? null);

    if (initialDraft) {
      setUnitPrice(initialDraft.unitPrice || (matchedVariant ? getTierPrice(matchedVariant, defaultPriceTier) : ''));
      const draftMode = !useTanks && initialDraft.inputMode === 'per_tank' ? 'total' : initialDraft.inputMode;
      setInputMode(draftMode);
      setValue(initialDraft.value || getDefaultAmount(draftMode, uType));
    } else {
      setUnitPrice(matchedVariant ? getTierPrice(matchedVariant, defaultPriceTier) : '');
      const initialMode: 'per_tank' | 'total' | 'packages' =
        uType === 'u' || !useTanks ? 'packages' : 'per_tank';
      setInputMode(initialMode);
      setValue(getDefaultAmount(initialMode, uType));
    }
  }, [visible, product, initialDraft, defaultPriceTier, useTanks]);

  const selectedVariant = useMemo(() => {
    if (!product) return null;
    return (
      product.variants.find((v) => v.id === selectedVariantId) ??
      product.variants[0] ??
      null
    );
  }, [product, selectedVariantId]);

  const unitType: UnitType =
    selectedVariant?.unitType === 'g' || selectedVariant?.unitType === 'u'
      ? selectedVariant.unitType
      : product?.unitType === 'g' || product?.unitType === 'u'
        ? product.unitType
        : 'ml';

  const catMeta = product ? getCategoryMeta(product.category) : null;
  const presets = getPresetAmounts(inputMode, unitType);

  const handleSelectVariant = (v: ProductVariantRow) => {
    setSelectedVariantId(v.id);
    const nextPrice = getTierPrice(v, priceTier);
    setUnitPrice(nextPrice);
    setError(null);
  };

  const handleSwitchTier = (tier: 'pvp' | 'net') => {
    setPriceTier(tier);
    if (selectedVariant) {
      setUnitPrice(getTierPrice(selectedVariant, tier));
    }
  };

  const handleSwitchMode = (nextMode: 'per_tank' | 'total' | 'packages') => {
    setInputMode(nextMode);
    setError(null);
    if (nextMode === 'packages' && Number(normalizeDecimalInput(value)) > 20) {
      setValue('1');
    } else if (nextMode !== 'packages' && unitType !== 'u' && Number(normalizeDecimalInput(value)) <= 2) {
      setValue('200');
    }
  };

  const handleStep = (direction: -1 | 1) => {
    const step = inputMode === 'packages' || unitType === 'u' ? 1 : 50;
    const current = Number(normalizeDecimalInput(value));
    const safeCurrent = Number.isFinite(current) && current > 0 ? current : 0;
    const next = Math.max(step === 1 ? 0.5 : 10, safeCurrent + direction * step);
    const formatted =
      step === 1 && !Number.isInteger(next) ? next.toFixed(1) : String(Math.round(next * 100) / 100);
    setValue(formatted);
    setError(null);
  };

  const preview = useMemo(() => {
    if (!selectedVariant) return null;
    const safeTanks = tanksCount > 0 ? tanksCount : 1;
    const priceStr = normalizeDecimalInput(unitPrice) || '0';
    const qtyStr = normalizeDecimalInput(value);
    const sizeStr = String(Number(selectedVariant.sizeValue));
    if (!qtyStr || Number.isNaN(Number(qtyStr)) || Number(qtyStr) <= 0) return null;
    if (Number.isNaN(Number(priceStr)) || Number(priceStr) < 0) return null;

    try {
      return calculateTankProductCuadre(
        inputMode === 'per_tank'
          ? { inputMode: 'per_tank', tanksCount: safeTanks, variantSize: sizeStr, unitPrice: priceStr, dosePerTank: qtyStr }
          : inputMode === 'packages'
            ? { inputMode: 'packages', tanksCount: safeTanks, variantSize: sizeStr, unitPrice: priceStr, packagesUsed: qtyStr }
            : { inputMode: 'total', tanksCount: safeTanks, variantSize: sizeStr, unitPrice: priceStr, totalQuantity: qtyStr }
      );
    } catch {
      return null;
    }
  }, [selectedVariant, tanksCount, unitPrice, value, inputMode]);

  const bulkSuggestion = useMemo(() => {
    if (!product || !selectedVariant || !preview) return null;
    return findBetterPresentationOption({
      currentVariantId: selectedVariant.id,
      currentVariantSize: Number(selectedVariant.sizeValue),
      currentUnitPrice: Number(normalizeDecimalInput(unitPrice) || '0'),
      totalQuantity: Number(preview.totalQuantity),
      unitType,
      priceTier,
      variants: product.variants,
    });
  }, [product, selectedVariant, preview, unitPrice, unitType, priceTier]);

  const handleConfirm = () => {
    if (!product || !selectedVariant) return;
    const normPrice = normalizeDecimalInput(unitPrice);
    const normVal = normalizeDecimalInput(value);
    if (normPrice === '' || Number.isNaN(Number(normPrice)) || Number(normPrice) < 0) {
      setShowPriceEditor(true);
      setError('Ingresa el precio del envase.');
      return;
    }
    if (!normVal || Number.isNaN(Number(normVal)) || Number(normVal) <= 0) {
      setError('Indica una cantidad mayor a 0.');
      return;
    }

    onConfirm({
      localKey: initialDraft?.localKey ?? `${selectedVariant.id}-${Date.now()}`,
      productId: product.id,
      productVariantId: selectedVariant.id,
      productName: product.name,
      variantLabel: selectedVariant.label,
      unitType,
      variantSize: String(Number(selectedVariant.sizeValue)),
      pvpPrice: selectedVariant.pvpPrice,
      netPrice: selectedVariant.netPrice,
      unitPrice: Number(normPrice).toFixed(2),
      inputMode,
      value: normVal,
      recommendedDose: product.recommendedDose,
    });
    onClose();
  };

  if (!product) return null;
  const major = getMajorUnitLabel(unitType);
  const displayPrice = normalizeDecimalInput(unitPrice);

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
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerText}>
                {catMeta ? (
                  <Text style={[styles.catLabel, { color: catMeta.color }]}>
                    {catMeta.label}
                  </Text>
                ) : null}
                <Text style={styles.title} numberOfLines={2}>
                  {product.name}
                </Text>
                {product.recommendedDose ? (
                  <Text style={styles.doseLine} numberOfLines={1}>
                    Guía: {product.recommendedDose}
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Cerrar">
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* 1. Presentación pills */}
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Presentación</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.sizeRow}
                >
                  {product.variants.map((v) => {
                    const active = selectedVariant?.id === v.id;
                    const p = getTierPrice(v, priceTier);
                    return (
                      <Pressable
                        key={v.id}
                        style={[styles.sizePill, active && styles.sizePillActive]}
                        onPress={() => handleSelectVariant(v)}
                      >
                        <Text style={[styles.sizeLabel, active && styles.sizeLabelActive]}>
                          {v.label}
                        </Text>
                        <Text style={[styles.sizePrice, active && styles.sizePriceActive, tabularNums]}>
                          {p ? `$${p}` : 'Editar $'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Price auto-loaded & quietly editable */}
                <Pressable
                  style={styles.priceToggleLink}
                  onPress={() => setShowPriceEditor((prev) => !prev)}
                >
                  <Text style={styles.priceInfoText}>
                    Precio envase:{' '}
                    <Text style={styles.priceInfoMono}>
                      {displayPrice ? `$${Number(displayPrice).toFixed(2)}` : 'Sin definir'}
                    </Text>
                    {selectedVariant ? ` (${priceTier === 'net' ? 'Neto' : 'P.V.P'})` : ''}
                  </Text>
                  <Text style={styles.editLinkText}>
                    {showPriceEditor ? 'Listo' : 'Cambiar'}
                  </Text>
                </Pressable>

                {showPriceEditor || !displayPrice ? (
                  <View style={styles.priceEditorBox}>
                    <View style={styles.tierRow}>
                      {(['pvp', 'net'] as const).map((tier) => (
                        <Pressable
                          key={tier}
                          style={[styles.tierChip, priceTier === tier && styles.tierChipActive]}
                          onPress={() => handleSwitchTier(tier)}
                        >
                          <Text
                            style={[
                              styles.tierText,
                              priceTier === tier && styles.tierTextActive,
                            ]}
                          >
                            {tier === 'pvp' ? 'P.V.P' : 'Neto'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={styles.priceInputWrap}>
                      <Text style={styles.currencyPrefix}>$</Text>
                      <TextInput
                        style={[styles.priceInput, tabularNums]}
                        keyboardType="decimal-pad"
                        value={unitPrice}
                        onChangeText={(t) => {
                          setUnitPrice(t);
                          setError(null);
                        }}
                        placeholder="0.00"
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>
                  </View>
                ) : null}
              </View>

              {/* 2. Quantity stepper */}
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionLabel}>
                    {inputMode === 'per_tank'
                      ? 'En cada tanque'
                      : inputMode === 'total'
                        ? 'Total a usar'
                        : 'Envases a usar'}
                  </Text>
                  <View style={styles.modePills}>
                    {(useTanks
                      ? ([
                          { key: 'per_tank', label: 'Por tanque' },
                          { key: 'total', label: 'Total' },
                          { key: 'packages', label: 'Envases' },
                        ] as const)
                      : ([
                          { key: 'packages', label: 'Envases' },
                          { key: 'total', label: `Por ${unitType}` },
                        ] as const)
                    ).map((m) => (
                      <Pressable
                        key={m.key}
                        style={[styles.modePill, inputMode === m.key && styles.modePillActive]}
                        onPress={() => handleSwitchMode(m.key)}
                      >
                        <Text
                          style={[
                            styles.modePillText,
                            inputMode === m.key && styles.modePillTextActive,
                          ]}
                        >
                          {m.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.stepperRow}>
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() => handleStep(-1)}
                    accessibilityLabel="Disminuir cantidad"
                  >
                    <Ionicons name="remove" size={22} color={colors.text} />
                  </Pressable>

                  <View style={styles.qtyCenter}>
                    <TextInput
                      style={[styles.qtyInput, tabularNums]}
                      keyboardType="decimal-pad"
                      value={value}
                      onChangeText={(t) => {
                        setValue(t);
                        setError(null);
                      }}
                    />
                    <Text style={styles.qtyUnit}>
                      {inputMode === 'packages' ? 'env.' : unitType}
                    </Text>
                  </View>

                  <Pressable
                    style={styles.stepBtn}
                    onPress={() => handleStep(1)}
                    accessibilityLabel="Aumentar cantidad"
                  >
                    <Ionicons name="add" size={22} color={colors.text} />
                  </Pressable>
                </View>

                {/* Silent live equation: shows the math without explaining */}
                {preview ? (
                  <Text style={styles.liveEquation}>
                    {inputMode === 'per_tank' && useTanks ? (
                      <>
                        <Text style={styles.eqMono}>
                          {formatSmartQty(preview.dosePerTank, unitType)}
                        </Text>
                        {' × '}
                        <Text style={styles.eqMono}>
                          {tanksCount} {tanksCount === 1 ? 'tanque' : 'tanques'}
                        </Text>
                        {' = '}
                        <Text style={styles.eqHighlight}>
                          {formatSmartQty(preview.totalQuantity, unitType)}
                        </Text>
                        {' en total'}
                      </>
                    ) : inputMode === 'total' && useTanks ? (
                      <>
                        <Text style={styles.eqMono}>
                          {formatSmartQty(preview.totalQuantity, unitType)}
                        </Text>
                        {' ÷ '}
                        <Text style={styles.eqMono}>
                          {tanksCount} {tanksCount === 1 ? 'tanque' : 'tanques'}
                        </Text>
                        {' = '}
                        <Text style={styles.eqHighlight}>
                          {formatSmartQty(preview.dosePerTank, unitType)}
                        </Text>
                        {'/tanque'}
                      </>
                    ) : (
                      <>
                        <Text style={styles.eqMono}>
                          {Number(preview.packagesUsed).toLocaleString('es-EC', {
                            maximumFractionDigits: 2,
                          })}{' '}
                          {Number(preview.packagesUsed) === 1 ? 'envase' : 'envases'}
                        </Text>
                        {' = '}
                        <Text style={styles.eqHighlight}>
                          {formatSmartQty(preview.totalQuantity, unitType)}
                        </Text>
                        {' total'}
                        {useTanks
                          ? ` (${formatSmartQty(preview.dosePerTank, unitType)}/tqe)`
                          : ''}
                      </>
                    )}
                  </Text>
                ) : null}

                {bulkSuggestion ? (
                  <View style={styles.bulkTipBox}>
                    <View style={styles.bulkTipInfo}>
                      <Text style={styles.bulkTipText}>
                        O{' '}
                        <Text style={styles.bulkTipStrong}>
                          {bulkSuggestion.altPackagesHeadline}
                        </Text>{' '}
                        (requiere medir
                        {bulkSuggestion.savings > 0.05
                          ? ` · ahorras ${formatMoney(bulkSuggestion.savings)}`
                          : ''}
                        )
                      </Text>
                    </View>
                    <Pressable
                      style={styles.bulkTipBtn}
                      onPress={() => {
                        const nextVar = product.variants.find(
                          (v) => v.id === bulkSuggestion.altVariantId
                        );
                        if (nextVar) handleSelectVariant(nextVar);
                      }}
                    >
                      <Text style={styles.bulkTipBtnText}>Cambiar</Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.presetsRow}>
                  {presets.map((preset) => {
                    const active = normalizeDecimalInput(value) === preset;
                    return (
                      <Pressable
                        key={preset}
                        style={[styles.presetChip, active && styles.presetChipActive]}
                        onPress={() => {
                          setValue(preset);
                          setError(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.presetText,
                            active && styles.presetTextActive,
                            tabularNums,
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </ScrollView>

            {/* Footer CTA */}
            <View style={styles.footer}>
              {preview ? (
                <Text style={[styles.microPreview, tabularNums]}>
                  {inputMode === 'per_tank' ? `× ${tanksCount} tanques · ` : ''}
                  Por tanque: {formatMoney(preview.costPerTank)}
                  {unitType !== 'u' ? ` · Ref. $${preview.costPerThousandDisplay}/${major}` : ''}
                </Text>
              ) : null}
              <Pressable style={[styles.ctaBtn, shadows.floating]} onPress={handleConfirm}>
                <Text style={styles.ctaText}>
                  {isEditingCartItem ? 'Actualizar' : 'Agregar'}
                  {preview ? ` · ${formatMoney(preview.totalCost)}` : ''}
                </Text>
              </Pressable>
            </View>
          </ResponsiveFrame>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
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
    backgroundColor: colors.card,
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
    gap: spacing.md,
  },
  headerText: { flex: 1, gap: 2 },
  catLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 28,
    lineHeight: 32,
    color: colors.text,
  },
  doseLine: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.xl,
  },
  section: { gap: spacing.sm },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  sizeRow: { gap: spacing.sm, paddingVertical: 2 },
  sizePill: {
    minWidth: 108,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 3,
  },
  sizePillActive: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.accentSoft,
  },
  sizeLabel: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  sizeLabelActive: { color: colors.primary },
  sizePrice: { fontSize: 15, color: colors.textSecondary },
  sizePriceActive: { color: colors.primary },
  priceToggleLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  priceInfoText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  priceInfoMono: { fontFamily: fonts.monoBold, color: colors.textSecondary },
  editLinkText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  priceEditorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  tierRow: { flexDirection: 'row', gap: 4 },
  tierChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  tierChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  tierText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.textSecondary },
  tierTextActive: { color: colors.surface },
  priceInputWrap: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    gap: 4,
  },
  currencyPrefix: { fontFamily: fonts.monoBold, fontSize: 14, color: colors.textMuted },
  priceInput: { flex: 1, minWidth: 0, width: '100%', fontSize: 16, color: colors.text, minHeight: 38 },
  modePills: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: 3,
    gap: 2,
  },
  modePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  modePillActive: { backgroundColor: colors.card },
  modePillText: { fontFamily: fonts.sansMedium, fontSize: 11, color: colors.textMuted },
  modePillTextActive: { fontFamily: fonts.sansBold, color: colors.text },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  stepBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyCenter: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    gap: 6,
  },
  qtyInput: {
    width: 82,
    minWidth: 64,
    maxWidth: 100,
    fontSize: 22,
    color: colors.text,
    textAlign: 'center',
  },
  qtyUnit: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.textMuted },
  liveEquation: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 2,
  },
  eqMono: {
    fontFamily: fonts.monoBold,
    color: colors.textSecondary,
  },
  eqHighlight: {
    fontFamily: fonts.monoBold,
    color: colors.primary,
  },
  bulkTipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: '#FAF5E8',
    borderWidth: 1,
    borderColor: '#E8DCB8',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  bulkTipInfo: { flex: 1, minWidth: 0 },
  bulkTipText: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  bulkTipStrong: { fontFamily: fonts.sansBold, color: colors.text },
  bulkTipBtn: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  bulkTipBtnText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  presetChip: {
    minWidth: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  presetChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  presetText: { fontSize: 12, color: colors.textSecondary },
  presetTextActive: { color: colors.surface },
  errorText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.danger },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
    gap: spacing.sm,
  },
  microPreview: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  ctaBtn: {
    minHeight: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.surface,
  },
});
