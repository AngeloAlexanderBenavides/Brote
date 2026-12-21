import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useFocusEffect, useRouter } from 'expo-router';
import { CustomProductModal } from '../../src/components/CustomProductModal';
import { UnitBadge } from '../../src/components/UnitBadge';
import {
  addVariantToProduct,
  listCatalogProducts,
  listCropsWithTotals,
  type CropWithTotals,
  type ProductVariantRow,
  type ProductWithVariants,
} from '../../src/db/repositories';
import {
  getMajorUnitLabel,
  normalizeDecimalInput,
  type UnitType,
} from '../../src/lib/cuadre';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ScreenFadeView } from '../../src/components/Motion';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import {
  colors,
  fonts,
  getCategoryMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
} from '../../src/theme/tokens';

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

function getVariantPrice(v: ProductVariantRow, tier: 'pvp' | 'net'): number | null {
  const raw =
    tier === 'net'
      ? v.netPrice ?? v.pvpPrice ?? v.referencePrice
      : v.pvpPrice ?? v.netPrice ?? v.referencePrice;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function getMinPrice(item: ProductWithVariants, tier: 'pvp' | 'net'): number | null {
  const vals = item.variants
    .map((v) => getVariantPrice(v, tier))
    .filter((x): x is number => x !== null);
  return vals.length > 0 ? Math.min(...vals) : null;
}

function getUnitEconomy(variant: ProductVariantRow, price: number | null, fallbackUnit: UnitType) {
  if (!price) return null;
  const size = Number(variant.sizeValue);
  if (!Number.isFinite(size) || size <= 0) return null;
  const uType: UnitType =
    variant.unitType === 'g' || variant.unitType === 'u' ? variant.unitType : fallbackUnit;
  if (uType === 'u') return `$${(price / size).toFixed(2)}/u`;
  const major = getMajorUnitLabel(uType);
  return `$${((price / size) * 1000).toFixed(2)}/${major}`;
}

export default function CatalogScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isSyncingCatalog = useAuthStore((s) => s.isSyncingCatalog);
  const catalogSyncMessage = useAuthStore((s) => s.catalogSyncMessage);
  const refreshCatalog = useAuthStore((s) => s.refreshCatalog);
  const refreshPendingCount = useAuthStore((s) => s.refreshPendingCount);
  const { horizontalPadding, topSafe, bottomSafe, modalBottomSafe } = useResponsive();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [priceTier, setPriceTier] = useState<'pvp' | 'net'>('pvp');
  const [items, setItems] = useState<ProductWithVariants[]>([]);
  const [crops, setCrops] = useState<CropWithTotals[]>([]);
  const [createVisible, setCreateVisible] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<ProductWithVariants | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [showCropPicker, setShowCropPicker] = useState(false);

  const [variantTarget, setVariantTarget] = useState<ProductWithVariants | null>(null);
  const [variantSize, setVariantSize] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [variantError, setVariantError] = useState<string | null>(null);

  const loadData = useCallback(() => {
    const next = listCatalogProducts({
      search,
      category: category === 'custom' ? 'all' : category,
      onlyCustom: category === 'custom',
      userId: user?.id,
    });
    setItems(next);
    if (user) {
      setCrops(listCropsWithTotals(user.id));
    }
    setSelectedProduct((prev) =>
      prev ? next.find((p) => p.id === prev.id) ?? prev : null
    );
  }, [search, category, user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleSync = async () => {
    await refreshCatalog();
    loadData();
  };

  const openProductSheet = (item: ProductWithVariants) => {
    setSelectedProduct(item);
    setSelectedVariantId(item.variants[0]?.id ?? null);
    setShowCropPicker(false);
  };

  const closeProductSheet = () => {
    setSelectedProduct(null);
    setSelectedVariantId(null);
    setShowCropPicker(false);
  };

  const selectedVariant = useMemo(() => {
    if (!selectedProduct) return null;
    return (
      selectedProduct.variants.find((v) => v.id === selectedVariantId) ??
      selectedProduct.variants[0] ??
      null
    );
  }, [selectedProduct, selectedVariantId]);

  const navigateToUseInCrop = (cropId: string) => {
    if (!selectedProduct || !selectedVariant) return;
    const price = getVariantPrice(selectedVariant, priceTier);
    const params = new URLSearchParams({
      productId: selectedProduct.id,
      variantId: selectedVariant.id,
    });
    if (price) params.set('price', price.toFixed(2));
    closeProductSheet();
    router.push(`/crops/${cropId}/add-investment?${params.toString()}` as never);
  };

  const handleUseInCropPress = () => {
    if (crops.length === 0) {
      closeProductSheet();
      router.push('/crops/new');
      return;
    }
    if (crops.length === 1) {
      navigateToUseInCrop(crops[0].id);
      return;
    }
    setShowCropPicker(true);
  };

  const handleAddVariant = () => {
    if (!variantTarget) return;
    const size = normalizeDecimalInput(variantSize);
    const price = normalizeDecimalInput(variantPrice);

    if (!size || Number.isNaN(Number(size)) || Number(size) <= 0) {
      setVariantError('Ingresa un tamaño mayor a 0');
      return;
    }

    try {
      const unitType: UnitType =
        variantTarget.unitType === 'g' ? 'g' : variantTarget.unitType === 'u' ? 'u' : 'ml';
      const prefix = unitType === 'ml' ? 'Envase' : unitType === 'g' ? 'Funda' : 'Unidad';
      addVariantToProduct(variantTarget.id, {
        label: `${prefix} ${size} ${unitType}`,
        unitType,
        sizeValue: size,
        referencePrice: price || null,
      });
      setVariantTarget(null);
      setVariantSize('');
      setVariantPrice('');
      setVariantError(null);
      refreshPendingCount();
      loadData();
    } catch (err) {
      setVariantError(err instanceof Error ? err.message : 'Error agregando presentación');
    }
  };

  const activeCategoryMeta = selectedProduct ? getCategoryMeta(selectedProduct.category) : null;
  const activeUnit: UnitType =
    selectedProduct?.unitType === 'g' || selectedProduct?.unitType === 'u'
      ? selectedProduct.unitType
      : 'ml';

  return (
    <ScreenFadeView style={styles.screen}>
      {/* Editorial paper header */}
      <View
        style={[
          styles.headerWrap,
          { paddingTop: topSafe + spacing.md, paddingHorizontal: horizontalPadding },
        ]}
      >
        <ResponsiveFrame style={styles.headerCol}>
          <View style={styles.headerTop}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>Catálogo</Text>
              <Text style={[styles.countText, tabularNums]}>{items.length}</Text>
            </View>
            <Pressable
              style={styles.syncIconBtn}
              onPress={handleSync}
              disabled={isSyncingCatalog}
              accessibilityLabel="Sincronizar catálogo"
            >
              {isSyncingCatalog ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="sync-outline" size={18} color={colors.text} />
              )}
            </Pressable>
          </View>

          {catalogSyncMessage ? (
            <Text style={styles.syncMsg}>{catalogSyncMessage}</Text>
          ) : null}

          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar producto o ingrediente activo…"
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {CATEGORY_CHIPS.map((f) => {
              const active = category === f.key;
              return (
                <Pressable
                  key={f.key}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setCategory(f.key)}
                >
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </ResponsiveFrame>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingHorizontal: horizontalPadding, paddingBottom: 158 + bottomSafe },
        ]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <ResponsiveFrame>
            <View style={[styles.emptyCard, shadows.card]}>
              <Text style={styles.emptyTitle}>Sin coincidencias.</Text>
              <Text style={styles.emptyText}>
                Prueba otro término o registra un producto fuera del catálogo.
              </Text>
              {user ? (
                <Pressable style={styles.emptyBtn} onPress={() => setCreateVisible(true)}>
                  <Text style={styles.emptyBtnText}>Crear producto</Text>
                </Pressable>
              ) : null}
            </View>
          </ResponsiveFrame>
        }
        renderItem={({ item }) => {
          const catMeta = getCategoryMeta(item.category);
          const minPrice = getMinPrice(item, priceTier);
          const uType: UnitType =
            item.unitType === 'g' ? 'g' : item.unitType === 'u' ? 'u' : 'ml';
          return (
            <ResponsiveFrame>
              <Pressable
                style={[styles.productCard, shadows.card]}
                onPress={() => openProductSheet(item)}
              >
                <View style={styles.cardBody}>
                  <View style={styles.cardMain}>
                    <View style={styles.nameRow}>
                      <View style={[styles.catDot, { backgroundColor: catMeta.color }]} />
                      <Text style={styles.productName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.userId ? (
                        <Text style={styles.customTag}>Propio</Text>
                      ) : null}
                    </View>
                    {item.activeIngredient ? (
                      <Text style={styles.ingredient} numberOfLines={1}>
                        {item.activeIngredient}
                      </Text>
                    ) : null}
                    <View style={styles.metaRow}>
                      <UnitBadge unitType={uType} />
                      <Text style={styles.catText}>{catMeta.label}</Text>
                    </View>
                  </View>

                  <View style={styles.cardRight}>
                    {minPrice ? (
                      <Text style={[styles.pricePreview, tabularNums]}>
                        ${minPrice.toFixed(2)}
                      </Text>
                    ) : (
                      <Text style={styles.priceEmpty}>—</Text>
                    )}
                    <View style={styles.varRow}>
                      <Text style={styles.varCount}>
                        {item.variants.length} {item.variants.length === 1 ? 'tam.' : 'tams.'}
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                    </View>
                  </View>
                </View>
              </Pressable>
            </ResponsiveFrame>
          );
        }}
      />

      {user ? (
        <>
          <Pressable
            style={[
              styles.fab,
              shadows.floating,
              { right: horizontalPadding, bottom: 78 + bottomSafe },
            ]}
            onPress={() => setCreateVisible(true)}
          >
            <Ionicons name="add" size={20} color={colors.surface} />
            <Text style={styles.fabText}>Nuevo producto</Text>
          </Pressable>
          <CustomProductModal
            visible={createVisible}
            userId={user.id}
            onClose={() => setCreateVisible(false)}
            onCreated={() => {
              refreshPendingCount();
              loadData();
            }}
          />
        </>
      ) : null}

      {/* Tactile Editorial Bottom Sheet */}
      <Modal
        visible={Boolean(selectedProduct)}
        animationType="slide"
        transparent
        onRequestClose={closeProductSheet}
      >
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={closeProductSheet} />
          <View style={[styles.sheet, { paddingBottom: modalBottomSafe + spacing.sm }]}>
            <View style={styles.grabHandle} />
            <ResponsiveFrame style={styles.sheetInner}>
              {selectedProduct ? (
                <>
                  <View style={styles.sheetHeader}>
                    <View style={styles.sheetTitleCol}>
                      <View style={styles.sheetBadgeRow}>
                        {activeCategoryMeta ? (
                          <View
                            style={[styles.catPill, { backgroundColor: activeCategoryMeta.bg }]}
                          >
                            <Text style={[styles.catPillText, { color: activeCategoryMeta.color }]}>
                              {activeCategoryMeta.label}
                            </Text>
                          </View>
                        ) : null}
                        <Text style={styles.originText}>
                          {selectedProduct.userId ? 'Propio' : 'LP Agrícola'}
                        </Text>
                      </View>
                      <Text style={styles.sheetTitle}>{selectedProduct.name}</Text>
                    </View>
                    <Pressable
                      onPress={closeProductSheet}
                      style={styles.closeBtn}
                      accessibilityLabel="Cerrar"
                    >
                      <Ionicons name="close" size={20} color={colors.text} />
                    </Pressable>
                  </View>

                  <ScrollView
                    style={styles.sheetScroll}
                    contentContainerStyle={styles.sheetScrollContent}
                    showsVerticalScrollIndicator={false}
                  >
                    {selectedProduct.activeIngredient || selectedProduct.recommendedDose ? (
                      <View style={styles.infoBox}>
                        {selectedProduct.activeIngredient ? (
                          <Text style={styles.infoText}>{selectedProduct.activeIngredient}</Text>
                        ) : null}
                        {selectedProduct.recommendedDose ? (
                          <Text style={styles.infoDose}>
                            Dosis guía: {selectedProduct.recommendedDose}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Segmented PVP / Neto */}
                    <View style={styles.tierSegment}>
                      {(
                        [
                          { key: 'pvp', label: 'P.V.P' },
                          { key: 'net', label: 'Neto' },
                        ] as const
                      ).map((t) => {
                        const active = priceTier === t.key;
                        return (
                          <Pressable
                            key={t.key}
                            style={[styles.tierBtn, active && styles.tierBtnActive]}
                            onPress={() => setPriceTier(t.key)}
                          >
                            <Text style={[styles.tierBtnText, active && styles.tierBtnTextActive]}>
                              {t.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {!showCropPicker ? (
                      <>
                        <Text style={styles.sheetSectionLabel}>
                          Presentaciones ({selectedProduct.variants.length})
                        </Text>

                        <View style={styles.variantsList}>
                          {selectedProduct.variants.map((v) => {
                            const price = getVariantPrice(v, priceTier);
                            const economy = getUnitEconomy(v, price, activeUnit);
                            const isSelected = selectedVariant?.id === v.id;
                            return (
                              <Pressable
                                key={v.id}
                                style={[
                                  styles.variantCard,
                                  isSelected && styles.variantCardSelected,
                                ]}
                                onPress={() => setSelectedVariantId(v.id)}
                              >
                                <View style={styles.variantLeft}>
                                  <Text style={styles.variantLabel}>{v.label}</Text>
                                  {economy ? (
                                    <Text
                                      style={[
                                        styles.variantEconomy,
                                        isSelected && { color: colors.primary },
                                        tabularNums,
                                      ]}
                                    >
                                      {economy}
                                    </Text>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    styles.variantPrice,
                                    isSelected && { color: colors.primary },
                                    tabularNums,
                                  ]}
                                >
                                  {price ? `$${price.toFixed(2)}` : 'Editable'}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>

                        {selectedProduct.userId === user?.id ? (
                          <Pressable
                            style={styles.addVarBtn}
                            onPress={() => {
                              setVariantTarget(selectedProduct);
                              setVariantSize('');
                              setVariantPrice('');
                              setVariantError(null);
                            }}
                          >
                            <Ionicons name="add" size={18} color={colors.primary} />
                            <Text style={styles.addVarText}>Agregar presentación</Text>
                          </Pressable>
                        ) : null}
                      </>
                    ) : (
                      <View style={styles.cropPickSection}>
                        <Pressable
                          style={styles.backToVar}
                          onPress={() => setShowCropPicker(false)}
                        >
                          <Ionicons name="arrow-back" size={16} color={colors.text} />
                          <Text style={styles.backToVarText}>Cambiar presentación</Text>
                        </Pressable>
                        <Text style={styles.sheetSectionLabel}>¿En qué siembra lo usarás?</Text>
                        <View style={styles.variantsList}>
                          {crops.map((c) => (
                            <Pressable
                              key={c.id}
                              style={styles.cropOption}
                              onPress={() => navigateToUseInCrop(c.id)}
                            >
                              <View style={styles.cropOptionInfo}>
                                <Text style={styles.cropOptionName}>{c.name}</Text>
                                <Text style={styles.cropOptionSub} numberOfLines={1}>
                                  {[c.cropType, c.location].filter(Boolean).join(' · ') ||
                                    'Abrir calculadora'}
                                </Text>
                              </View>
                              <Ionicons name="chevron-forward" size={18} color={colors.text} />
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
                  </ScrollView>

                  {!showCropPicker && selectedVariant ? (
                    <View style={styles.sheetFooter}>
                      <Pressable
                        style={[styles.useBtn, shadows.floating]}
                        onPress={handleUseInCropPress}
                      >
                        <Text style={styles.useBtnText}>
                          {crops.length === 0
                            ? 'Crear siembra para usarlo'
                            : crops.length === 1
                              ? `Usar en ${crops[0].name}`
                              : 'Usar en una siembra'}
                        </Text>
                        <Ionicons name="arrow-forward" size={18} color={colors.surface} />
                      </Pressable>
                    </View>
                  ) : null}
                </>
              ) : null}
            </ResponsiveFrame>
          </View>
        </View>
      </Modal>

      {/* Add variant dialog */}
      <Modal
        visible={Boolean(variantTarget)}
        animationType="fade"
        transparent
        onRequestClose={() => setVariantTarget(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={[styles.modalCard, shadows.card]}>
            <Text style={styles.modalTitle}>
              Nueva presentación ({variantTarget?.unitType ?? 'ml'})
            </Text>
            <Text style={styles.modalSub}>{variantTarget?.name}</Text>

            <TextInput
              style={styles.modalInput}
              keyboardType="decimal-pad"
              placeholder={`Tamaño en ${variantTarget?.unitType ?? 'ml'} (ej. 1000)`}
              placeholderTextColor={colors.textMuted}
              value={variantSize}
              onChangeText={setVariantSize}
            />
            <TextInput
              style={styles.modalInput}
              keyboardType="decimal-pad"
              placeholder="Precio referencia ($) opcional"
              placeholderTextColor={colors.textMuted}
              value={variantPrice}
              onChangeText={setVariantPrice}
            />
            {variantError ? <Text style={styles.error}>{variantError}</Text> : null}

            <View style={styles.modalBtns}>
              <Pressable style={styles.cancelBtn} onPress={() => setVariantTarget(null)}>
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleAddVariant}>
                <Text style={styles.confirmBtnText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenFadeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  headerWrap: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.md,
  },
  headerCol: { gap: spacing.sm },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: {
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 38,
    color: colors.text,
  },
  countText: { fontSize: 13, color: colors.textMuted },
  syncIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncMsg: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.primary },
  searchWrap: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    fontFamily: fonts.sans,
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    fontSize: 16,
    color: colors.text,
  },
  filterRow: { gap: spacing.xs, paddingTop: spacing.xs },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  filterChipText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  filterChipTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  listContent: { paddingTop: spacing.md, gap: spacing.sm },
  productCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cardMain: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  catDot: { width: 7, height: 7, borderRadius: 4 },
  productName: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.text,
    flexShrink: 1,
  },
  customTag: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  ingredient: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  catText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  cardRight: { alignItems: 'flex-end', flexShrink: 0, gap: 3 },
  pricePreview: { fontSize: 15, color: colors.text },
  priceEmpty: { fontSize: 14, color: colors.textMuted },
  varRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  varCount: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  emptyText: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  emptyBtn: {
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginTop: spacing.xs,
  },
  emptyBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 14 },
  fab: {
    position: 'absolute',
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fabText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 14 },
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
    maxHeight: '86%',
    paddingTop: spacing.sm,
  },
  grabHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  sheetInner: { maxHeight: '100%' },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  sheetTitleCol: { flex: 1, gap: spacing.xs },
  sheetBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  catPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radii.pill },
  catPillText: { fontFamily: fonts.sansBold, fontSize: 11 },
  originText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textMuted },
  sheetTitle: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 34, color: colors.text },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: { maxHeight: 440 },
  sheetScrollContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  infoBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  infoText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  infoDose: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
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
  sheetSectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  variantsList: { gap: spacing.sm },
  variantCard: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  variantCardSelected: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.accentSoft,
  },
  variantLeft: { flex: 1, gap: 2 },
  variantLabel: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  variantEconomy: { fontSize: 12, color: colors.textMuted },
  variantPrice: { fontSize: 17, color: colors.text },
  addVarBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  addVarText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  cropPickSection: { gap: spacing.md },
  backToVar: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  backToVarText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  cropOption: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cropOptionInfo: { flex: 1, gap: 2 },
  cropOptionName: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  cropOptionSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  sheetFooter: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  useBtn: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  useBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 15 },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 21, 19, 0.45)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitle: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.text },
  modalSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, marginTop: -8 },
  modalInput: {
    fontFamily: fonts.sans,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  error: { fontFamily: fonts.sansMedium, color: colors.danger, fontSize: 13 },
  modalBtns: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end' },
  cancelBtn: { paddingVertical: 12, paddingHorizontal: 16 },
  cancelBtnText: { fontFamily: fonts.sansBold, color: colors.textMuted },
  confirmBtn: {
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingVertical: 12,
    paddingHorizontal: 22,
  },
  confirmBtnText: { fontFamily: fonts.sansBold, color: colors.surface },
});
