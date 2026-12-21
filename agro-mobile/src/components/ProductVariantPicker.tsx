import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  listCatalogProducts,
  type ProductVariantRow,
  type ProductWithVariants,
} from '../db/repositories';
import { getMajorUnitLabel, type UnitType } from '../lib/cuadre';
import { ResponsiveFrame, useResponsive } from '../theme/responsive';
import {
  colors,
  fonts,
  getCategoryMeta,
  radii,
  spacing,
  tabularNums,
} from '../theme/tokens';
import { UnitBadge } from './UnitBadge';

const CATEGORY_CHIPS = [
  { key: 'all', label: 'Todos' },
  { key: 'herbicida', label: 'Herbicidas' },
  { key: 'insecticida', label: 'Insecticidas' },
  { key: 'fungicida', label: 'Fungicidas' },
  { key: 'fertilizante', label: 'Foliares' },
  { key: 'coadyuvante', label: 'Fijadores' },
  { key: 'metalosato', label: 'Metalosatos' },
  { key: 'nematicida', label: 'Nematicidas' },
  { key: 'biologico', label: 'Biológicos' },
  { key: 'plantula', label: 'Plántulas' },
  { key: 'custom', label: 'Propios' },
] as const;

interface ProductVariantPickerProps {
  visible: boolean;
  userId?: string;
  title?: string;
  onClose: () => void;
  onOpenCustomCreate: (searchText: string) => void;
  onSelect: (product: ProductWithVariants, variant: ProductVariantRow, chosenPrice: string) => void;
}

function resolvePrice(v: ProductVariantRow, tier: 'pvp' | 'net'): number | null {
  const raw =
    tier === 'net'
      ? v.netPrice ?? v.pvpPrice ?? v.referencePrice
      : v.pvpPrice ?? v.netPrice ?? v.referencePrice;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function ProductVariantPicker({
  visible,
  userId,
  title = 'Agregar producto',
  onClose,
  onOpenCustomCreate,
  onSelect,
}: ProductVariantPickerProps) {
  const { modalBottomSafe } = useResponsive();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [priceTier, setPriceTier] = useState<'pvp' | 'net'>('pvp');
  const [activeProduct, setActiveProduct] = useState<ProductWithVariants | null>(null);

  const products = useMemo(() => {
    if (!visible) return [];
    return listCatalogProducts({
      search,
      category: category === 'custom' ? 'all' : category,
      onlyCustom: category === 'custom',
      userId,
    });
  }, [visible, search, category, userId]);

  const handleClose = () => {
    setActiveProduct(null);
    onClose();
  };

  const handleChooseVariant = (product: ProductWithVariants, variant: ProductVariantRow) => {
    const price = resolvePrice(variant, priceTier);
    setActiveProduct(null);
    onSelect(product, variant, price ? price.toFixed(2) : '');
    onClose();
  };

  const handleTapProduct = (product: ProductWithVariants) => {
    if (product.variants.length === 1) {
      handleChooseVariant(product, product.variants[0]);
      return;
    }
    setActiveProduct(product);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={[styles.sheet, { paddingBottom: modalBottomSafe }]}>
          <View style={styles.grabHandle} />
          <ResponsiveFrame style={styles.sheetInner}>
            <View style={styles.header}>
              {activeProduct ? (
                <Pressable
                  style={styles.iconCircle}
                  onPress={() => setActiveProduct(null)}
                  accessibilityLabel="Volver a productos"
                >
                  <Ionicons name="arrow-back" size={18} color={colors.text} />
                </Pressable>
              ) : null}
              <Text style={styles.title} numberOfLines={1}>
                {activeProduct ? activeProduct.name : title}
              </Text>
              <Pressable
                style={styles.iconCircle}
                onPress={handleClose}
                accessibilityLabel="Cerrar"
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            {activeProduct ? (
              <ScrollView contentContainerStyle={styles.stepTwoContent}>
                <Text style={styles.stepHint}>Paso 2 · Elige presentación</Text>

                {activeProduct.recommendedDose ? (
                  <View style={styles.doseBox}>
                    <Text style={styles.doseText}>
                      Dosis guía: {activeProduct.recommendedDose}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.tierSegment}>
                  {(
                    [
                      { key: 'pvp', label: 'P.V.P' },
                      { key: 'net', label: 'Neto' },
                    ] as const
                  ).map((t) => (
                    <Pressable
                      key={t.key}
                      style={[styles.tierBtn, priceTier === t.key && styles.tierBtnActive]}
                      onPress={() => setPriceTier(t.key)}
                    >
                      <Text
                        style={[
                          styles.tierBtnText,
                          priceTier === t.key && styles.tierBtnTextActive,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.variantsList}>
                  {activeProduct.variants.map((v) => {
                    const price = resolvePrice(v, priceTier);
                    const size = Number(v.sizeValue);
                    const uType: UnitType =
                      v.unitType === 'g' || v.unitType === 'u'
                        ? v.unitType
                        : activeProduct.unitType === 'g' || activeProduct.unitType === 'u'
                          ? activeProduct.unitType
                          : 'ml';
                    const major = getMajorUnitLabel(uType);
                    const economy =
                      price && size > 0
                        ? uType === 'u'
                          ? `$${(price / size).toFixed(2)}/u`
                          : `$${((price / size) * 1000).toFixed(2)}/${major}`
                        : null;

                    return (
                      <Pressable
                        key={v.id}
                        style={styles.variantCard}
                        onPress={() => handleChooseVariant(activeProduct, v)}
                      >
                        <View style={styles.variantLeft}>
                          <Text style={styles.variantLabel}>{v.label}</Text>
                          {economy ? (
                            <Text style={[styles.variantEco, tabularNums]}>{economy}</Text>
                          ) : null}
                        </View>
                        <View style={styles.variantRight}>
                          <Text style={[styles.variantPrice, tabularNums]}>
                            {price ? `$${price.toFixed(2)}` : 'Editable'}
                          </Text>
                          <Ionicons name="add-circle" size={22} color={colors.primary} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            ) : (
              <>
                <View style={styles.controls}>
                  <View style={styles.searchRow}>
                    <View style={styles.searchWrap}>
                      <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                      <TextInput
                        style={styles.searchInput}
                        placeholder="Buscar producto o ingrediente…"
                        placeholderTextColor={colors.textMuted}
                        value={search}
                        onChangeText={setSearch}
                        autoCorrect={false}
                      />
                    </View>
                    <Pressable
                      style={styles.newBtn}
                      onPress={() => {
                        handleClose();
                        onOpenCustomCreate(search);
                      }}
                    >
                      <Ionicons name="add" size={16} color={colors.primary} />
                      <Text style={styles.newBtnText}>Nuevo</Text>
                    </Pressable>
                  </View>

                  <View style={styles.priceToggleRow}>
                    <Text style={styles.priceLabel}>Precio:</Text>
                    {(['pvp', 'net'] as const).map((tier) => (
                      <Pressable
                        key={tier}
                        style={[styles.tierChip, priceTier === tier && styles.tierChipActive]}
                        onPress={() => setPriceTier(tier)}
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

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipsScroll}
                  >
                    {CATEGORY_CHIPS.map((c) => (
                      <Pressable
                        key={c.key}
                        style={[styles.catChip, category === c.key && styles.catChipActive]}
                        onPress={() => setCategory(c.key)}
                      >
                        <Text
                          style={[styles.catText, category === c.key && styles.catTextActive]}
                        >
                          {c.label}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>

                <FlatList
                  data={products}
                  keyExtractor={(item) => item.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.listContent}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyText}>No encontramos coincidencias.</Text>
                      <Pressable
                        style={styles.emptyBtn}
                        onPress={() => {
                          handleClose();
                          onOpenCustomCreate(search);
                        }}
                      >
                        <Text style={styles.emptyBtnText}>Crear fuera de catálogo</Text>
                      </Pressable>
                    </View>
                  }
                  renderItem={({ item }) => {
                    const catMeta = getCategoryMeta(item.category);
                    const uType: UnitType =
                      item.unitType === 'g' ? 'g' : item.unitType === 'u' ? 'u' : 'ml';
                    const singleVar = item.variants.length === 1 ? item.variants[0] : null;
                    const singlePrice = singleVar ? resolvePrice(singleVar, priceTier) : null;

                    return (
                      <Pressable
                        style={styles.productRow}
                        onPress={() => handleTapProduct(item)}
                      >
                        <View style={[styles.catDot, { backgroundColor: catMeta.color }]} />
                        <View style={styles.productInfo}>
                          <Text style={styles.productName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          {item.activeIngredient ? (
                            <Text style={styles.ingredient} numberOfLines={1}>
                              {item.activeIngredient}
                            </Text>
                          ) : null}
                          <View style={styles.metaRow}>
                            <UnitBadge unitType={uType} />
                            <Text style={styles.variantCount}>
                              {singleVar
                                ? singleVar.label
                                : `${item.variants.length} tamaños`}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.rowRight}>
                          {singleVar ? (
                            <Text style={[styles.quickPrice, tabularNums]}>
                              {singlePrice ? `$${singlePrice.toFixed(2)}` : 'Elegir'}
                            </Text>
                          ) : (
                            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                          )}
                        </View>
                      </Pressable>
                    );
                  }}
                />
              </>
            )}
          </ResponsiveFrame>
        </View>
      </View>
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
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    height: '88%',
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
  sheetInner: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, flex: 1 },
  controls: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchRow: { flexDirection: 'row', gap: spacing.sm },
  searchWrap: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    fontFamily: fonts.sans,
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    fontSize: 16,
    color: colors.text,
  },
  newBtn: {
    minHeight: 46,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  newBtnText: { fontFamily: fonts.sansBold, color: colors.primary, fontSize: 13 },
  priceToggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  priceLabel: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textMuted, marginRight: 4 },
  tierChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  tierChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  tierText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  tierTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  chipsScroll: { gap: spacing.xs, paddingVertical: 2 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  catChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  catText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  catTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  listContent: { padding: spacing.md, gap: spacing.sm, paddingBottom: 32 },
  productRow: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  catDot: { width: 7, height: 7, borderRadius: 4 },
  productInfo: { flex: 1, gap: 3 },
  productName: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  ingredient: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  variantCount: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textMuted },
  rowRight: { alignItems: 'flex-end' },
  quickPrice: { fontSize: 15, color: colors.text },
  stepTwoContent: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  stepHint: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1 },
  doseBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  doseText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  tierSegment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: 4,
    gap: 4,
  },
  tierBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierBtnActive: { backgroundColor: colors.card },
  tierBtnText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textMuted },
  tierBtnTextActive: { fontFamily: fonts.sansBold, color: colors.text },
  variantsList: { gap: spacing.sm },
  variantCard: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  variantLeft: { flex: 1, gap: 2 },
  variantLabel: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  variantEco: { fontSize: 12, color: colors.textMuted },
  variantRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  variantPrice: { fontSize: 16, color: colors.text },
  emptyBox: { padding: spacing.xl, alignItems: 'center', gap: spacing.md },
  emptyText: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted },
  emptyBtn: {
    backgroundColor: colors.text,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
  },
  emptyBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 14 },
});
