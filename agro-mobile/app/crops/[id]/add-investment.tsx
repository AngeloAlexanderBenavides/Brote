import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Decimal } from 'decimal.js';
import { CartCheckoutSheet } from '../../../src/components/CartCheckoutSheet';
import { CustomProductModal } from '../../../src/components/CustomProductModal';
import {
  QuickAddProductSheet,
  type CartItemDraft,
} from '../../../src/components/QuickAddProductSheet';
import { UnitBadge } from '../../../src/components/UnitBadge';
import {
  createOtherExpense,
  createProductInvestment,
  createTankApplication,
  getSyncMeta,
  listCatalogProducts,
  listRecentUsedProductIds,
  setSyncMeta,
  type ProductRow,
  type ProductVariantRow,
  type ProductWithVariants,
} from '../../../src/db/repositories';
import {
  calculateTankProductCuadre,
  formatMoney,
  normalizeDecimalInput,
  type UnitType,
} from '../../../src/lib/cuadre';
import { createSharedRecipe } from '../../../src/lib/api';
import { shareRecipeLink } from '../../../src/lib/shareRecipe';
import { useAuthStore } from '../../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../../src/theme/responsive';
import {
  colors,
  fonts,
  getCategoryMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
} from '../../../src/theme/tokens';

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

function getMinPrice(item: ProductWithVariants, tier: 'pvp' | 'net'): number | null {
  const vals = item.variants
    .map((v) => {
      const raw =
        tier === 'net'
          ? v.netPrice ?? v.pvpPrice ?? v.referencePrice
          : v.pvpPrice ?? v.netPrice ?? v.referencePrice;
      const n = raw ? Number(raw) : NaN;
      return Number.isFinite(n) && n > 0 ? n : null;
    })
    .filter((x): x is number => x !== null);
  return vals.length > 0 ? Math.min(...vals) : null;
}

export default function AddInvestmentScreen() {
  const {
    id: cropId,
    productId: paramProductId,
    variantId: paramVariantId,
    price: paramPrice,
  } = useLocalSearchParams<{
    id: string;
    productId?: string;
    variantId?: string;
    price?: string;
  }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const refreshPendingCount = useAuthStore((s) => s.refreshPendingCount);
  const { horizontalPadding, bottomSafe } = useResponsive();

  const [tab, setTab] = useState<'store' | 'other'>('store');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [priceTier] = useState<'pvp' | 'net'>('pvp');
  const [catalogVersion, setCatalogVersion] = useState(0);

  // Cart & checkout state
  const [cartItems, setCartItems] = useState<CartItemDraft[]>([]);
  const [useTanks, setUseTanks] = useState(true);
  const [tanksCount, setTanksCount] = useState('2');
  const [tankCapacity, setTankCapacity] = useState<string>(() => {
    try {
      return getSyncMeta('brote_last_tank_cap') ?? '200';
    } catch {
      return '200';
    }
  });
  const [appTitle, setAppTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [sharingRecipe, setSharingRecipe] = useState(false);

  // Sheets
  const [quickProduct, setQuickProduct] = useState<ProductWithVariants | null>(null);
  const [quickDraft, setQuickDraft] = useState<CartItemDraft | null>(null);
  const [quickEditingCart, setQuickEditingCart] = useState(false);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [customModalVisible, setCustomModalVisible] = useState(false);

  // Other expense state
  const [expenseLabel, setExpenseLabel] = useState('');
  const [expenseCost, setExpenseCost] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');
  const [expenseError, setExpenseError] = useState<string | null>(null);

  const allProducts = useMemo(() => {
    void catalogVersion;
    return listCatalogProducts({ userId: user?.id });
  }, [user?.id, catalogVersion]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (category === 'custom' && !p.userId) return false;
      if (category !== 'all' && category !== 'custom' && p.category !== category) return false;
      if (q) {
        const hay = `${p.name} ${p.activeIngredient ?? ''} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProducts, search, category]);

  const recentProducts = useMemo(() => {
    if (!user) return [];
    const ids = listRecentUsedProductIds(user.id, 6);
    const byId = new Map(allProducts.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((p): p is ProductWithVariants => Boolean(p));
  }, [user, allProducts]);

  const cartCountByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      if (!item.productId) continue;
      map.set(item.productId, (map.get(item.productId) ?? 0) + 1);
    }
    return map;
  }, [cartItems]);

  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current || !paramProductId || allProducts.length === 0) return;
    const found = allProducts.find((p) => p.id === paramProductId);
    if (!found) return;
    const variant =
      (paramVariantId ? found.variants.find((v) => v.id === paramVariantId) : undefined) ??
      found.variants[0];
    if (!variant) return;

    prefillAppliedRef.current = true;
    const vUnit: UnitType =
      variant.unitType === 'g' || variant.unitType === 'u'
        ? variant.unitType
        : found.unitType === 'g' || found.unitType === 'u'
          ? found.unitType
          : 'ml';
    const rawPrice =
      paramPrice ?? variant.pvpPrice ?? variant.netPrice ?? variant.referencePrice ?? '';
    setQuickProduct(found);
    setQuickEditingCart(false);
    setQuickDraft({
      localKey: `${variant.id}-${Date.now()}`,
      productId: found.id,
      productVariantId: variant.id,
      productName: found.name,
      variantLabel: variant.label,
      unitType: vUnit,
      variantSize: String(Number(variant.sizeValue)),
      pvpPrice: variant.pvpPrice,
      netPrice: variant.netPrice,
      unitPrice: rawPrice ? Number(rawPrice).toFixed(2) : '',
      inputMode: vUnit === 'u' ? 'packages' : 'per_tank',
      value: vUnit === 'u' ? '1' : '200',
      recommendedDose: found.recommendedDose,
    });
  }, [paramProductId, paramVariantId, paramPrice, allProducts]);

  const safeTanks = useMemo(() => {
    const n = Number(normalizeDecimalInput(tanksCount));
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [tanksCount]);

  const cartTotal = useMemo(() => {
    let total = new Decimal(0);
    for (const item of cartItems) {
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
      } catch {
        // skip invalid draft
      }
    }
    return total.toFixed(2);
  }, [cartItems, useTanks, safeTanks]);

  const openQuickAdd = (product: ProductWithVariants) => {
    setQuickDraft(null);
    setQuickEditingCart(false);
    setQuickProduct(product);
  };

  const handleEditCartItem = (draft: CartItemDraft) => {
    const found =
      (draft.productId ? allProducts.find((p) => p.id === draft.productId) : undefined) ?? {
        id: draft.productId ?? draft.localKey,
        userId: user?.id ?? null,
        name: draft.productName,
        category: 'otro',
        unitType: draft.unitType,
        activeIngredient: null,
        recommendedDose: draft.recommendedDose,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deletedAt: null,
        variants: [
          {
            id: draft.productVariantId ?? draft.localKey,
            productId: draft.productId ?? draft.localKey,
            sku: null,
            label: draft.variantLabel,
            unitType: draft.unitType,
            sizeValue: draft.variantSize,
            pvpPrice: draft.pvpPrice,
            netPrice: draft.netPrice,
            referencePrice: draft.unitPrice,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            deletedAt: null,
          },
        ],
      };
    setQuickDraft(draft);
    setQuickEditingCart(true);
    setQuickProduct(found);
  };

  const handleConfirmQuickAdd = (draft: CartItemDraft) => {
    setCartItems((prev) => {
      const idx = prev.findIndex((x) => x.localKey === draft.localKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = draft;
        return copy;
      }
      return [...prev, draft];
    });
    setCheckoutError(null);
  };

  const handleRemoveCartItem = (localKey: string) => {
    setCartItems((prev) => {
      const next = prev.filter((x) => x.localKey !== localKey);
      if (next.length === 0) setCheckoutVisible(false);
      return next;
    });
  };

  const handleChangeCapacity = (cap: string) => {
    setTankCapacity(cap);
    try {
      setSyncMeta('brote_last_tank_cap', cap);
    } catch {
      // ignore if storage unavailable
    }
  };

  const handleCustomCreated = (product: ProductRow, variant: ProductVariantRow) => {
    setCatalogVersion((v) => v + 1);
    const wrapped: ProductWithVariants = { ...product, variants: [variant] };
    setQuickDraft(null);
    setQuickEditingCart(false);
    setQuickProduct(wrapped);
  };

  const handleShareCartRecipe = async () => {
    if (cartItems.length === 0) return;
    setCheckoutError(null);
    setSharingRecipe(true);
    try {
      const tStr = normalizeDecimalInput(tanksCount);
      const tNum = Number(tStr) > 0 ? Number(tStr) : 1;
      const itemsPayload = cartItems.map((item) => {
        let dosePerTank = Number(item.value) || 1;
        if (item.inputMode !== 'per_tank') {
          try {
            const calc = calculateTankProductCuadre(
              item.inputMode === 'packages'
                ? {
                    inputMode: 'packages',
                    tanksCount: tNum,
                    variantSize: item.variantSize,
                    unitPrice: item.unitPrice,
                    packagesUsed: item.value,
                  }
                : {
                    inputMode: 'total',
                    tanksCount: tNum,
                    variantSize: item.variantSize,
                    unitPrice: item.unitPrice,
                    totalQuantity: item.value,
                  }
            );
            dosePerTank = Number(calc.dosePerTank) || 1;
          } catch {
            dosePerTank = 1;
          }
        }
        return {
          id: item.localKey,
          productId: item.productId,
          productVariantId: item.productVariantId,
          productName: item.productName,
          variantLabel: item.variantLabel,
          unitType: item.unitType,
          variantSize: Number(item.variantSize) || 1,
          unitPrice: Number(item.unitPrice) || 0,
          dosePerTank,
        };
      });

      const res = await createSharedRecipe({
        title:
          appTitle.trim() ||
          `Mezcla (${tNum} ${tNum === 1 ? 'tanque' : 'tanques'})`,
        tanksCount: tNum,
        tankCapacityLiters: Number(tankCapacity) || 200,
        notes: notes.trim() || null,
        items: itemsPayload,
      });
      const outcome = await shareRecipeLink(res.recipe);
      if (outcome === 'cancelled') return;
      setCheckoutError(
        outcome === 'copied'
          ? `Enlace copiado: ${res.recipe.code}`
          : `Receta compartida (${res.recipe.code}).`
      );
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'No se pudo compartir la receta.'
      );
    } finally {
      setSharingRecipe(false);
    }
  };

  const handleConfirmSaveCart = () => {
    if (!user || !cropId) return;
    setCheckoutError(null);
    if (cartItems.length === 0) {
      setCheckoutError('Agrega al menos un producto.');
      return;
    }

    try {
      if (useTanks) {
        const tStr = normalizeDecimalInput(tanksCount);
        if (!tStr || Number.isNaN(Number(tStr)) || Number(tStr) <= 0) {
          setCheckoutError('El número de tanques debe ser mayor a 0.');
          return;
        }
        createTankApplication(user.id, cropId, {
          title:
            appTitle.trim() ||
            `Fumigación (${tStr} ${Number(tStr) === 1 ? 'tanque' : 'tanques'})`,
          tanksCount: tStr,
          tankCapacityLiters: tankCapacity || '200',
          notes,
          items: cartItems.map((item) => ({
            productId: item.productId,
            productVariantId: item.productVariantId,
            productNameSnapshot: item.productName,
            unitType: item.unitType,
            variantSize: item.variantSize,
            unitPrice: item.unitPrice,
            inputMode: item.inputMode,
            value: item.value,
          })),
        });
      } else {
        for (const item of cartItems) {
          createProductInvestment(user.id, cropId, {
            productId: item.productId,
            productVariantId: item.productVariantId,
            productNameSnapshot: item.productName,
            unitType: item.unitType,
            variantSize: item.variantSize,
            unitPrice: item.unitPrice,
            mode: item.inputMode === 'packages' ? 'packages' : 'dosage',
            quantityInput: item.value,
            notes,
          });
        }
      }
      setCheckoutVisible(false);
      refreshPendingCount();
      router.replace(`/crops/${cropId}?saved=1`);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'No se pudo guardar la compra.');
    }
  };

  const handleSaveOtherExpense = () => {
    if (!user || !cropId) return;
    setExpenseError(null);
    const cost = normalizeDecimalInput(expenseCost);
    if (!expenseLabel.trim()) {
      setExpenseError('Escribe el concepto del gasto.');
      return;
    }
    if (!cost || Number.isNaN(Number(cost)) || Number(cost) < 0) {
      setExpenseError('Ingresa un monto válido.');
      return;
    }
    try {
      createOtherExpense(user.id, cropId, {
        customLabel: expenseLabel.trim(),
        totalCost: cost,
        notes: expenseNotes,
      });
      refreshPendingCount();
      router.replace(`/crops/${cropId}?saved=1`);
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'No se pudo guardar el gasto.');
    }
  };

  const stepTopTanks = (delta: -1 | 1) => {
    const next = Math.max(1, Math.round((safeTanks + delta) * 10) / 10);
    setTanksCount(String(next));
  };

  const handleToggleUseTanks = (next: boolean) => {
    setUseTanks(next);
    if (!next) {
      setCartItems((prev) =>
        prev.map((item) =>
          item.inputMode === 'per_tank' ? { ...item, inputMode: 'total' } : item
        )
      );
    }
  };

  const showRecentShelf =
    search.trim() === '' && category === 'all' && recentProducts.length > 0;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: tab === 'store' ? 'Elegir insumos' : 'Otro gasto',
          headerRight: () => (
            <Pressable
              onPress={() => setTab(tab === 'store' ? 'other' : 'store')}
              style={styles.headerActionPill}
              hitSlop={8}
            >
              <Text style={styles.headerActionText}>
                {tab === 'store' ? 'Otro gasto' : 'Insumos'}
              </Text>
            </Pressable>
          ),
        }}
      />

      {tab === 'store' ? (
        <>
          {/* Calm sticky top: borderless tank context + pill search */}
          <View style={[styles.stickyTop, { paddingHorizontal: horizontalPadding }]}>
            <ResponsiveFrame style={styles.stickyInner}>
              {/* Borderless editorial context bar */}
              <View style={styles.contextBar}>
                {useTanks ? (
                  <>
                    <View style={styles.contextLeft}>
                      <Ionicons name="water-outline" size={15} color={colors.primary} />
                      <Text style={styles.contextMuted}>Mezcla</Text>
                      <Text style={styles.contextStrong}>
                        {safeTanks} {safeTanks === 1 ? 'tanque' : 'tanques'}
                      </Text>
                      <Pressable
                        onPress={() =>
                          handleChangeCapacity(tankCapacity === '20' ? '200' : '20')
                        }
                        style={styles.capChip}
                        hitSlop={6}
                      >
                        <Text style={styles.capChipText}>{tankCapacity} L</Text>
                      </Pressable>
                    </View>

                    <View style={styles.contextRight}>
                      <Pressable
                        style={styles.miniStepCircle}
                        onPress={() => stepTopTanks(-1)}
                        hitSlop={6}
                        accessibilityLabel="Quitar un tanque"
                      >
                        <Ionicons name="remove" size={14} color={colors.text} />
                      </Pressable>
                      <Pressable
                        style={styles.miniStepCircle}
                        onPress={() => stepTopTanks(1)}
                        hitSlop={6}
                        accessibilityLabel="Sumar un tanque"
                      >
                        <Ionicons name="add" size={14} color={colors.text} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleToggleUseTanks(false)}
                        hitSlop={6}
                        style={styles.modeSwitchTap}
                      >
                        <Text style={styles.contextSwitchText}>Suelto</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.contextLeft}>
                      <Ionicons name="bag-handle-outline" size={15} color={colors.textSecondary} />
                      <Text style={styles.contextStrong}>Compra suelta</Text>
                    </View>
                    <Pressable onPress={() => handleToggleUseTanks(true)} hitSlop={6}>
                      <Text style={styles.contextSwitchText}>Usar tanques</Text>
                    </Pressable>
                  </>
                )}
              </View>

              {/* Pill search + soft + Nuevo */}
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
                  {search.length > 0 ? (
                    <Pressable onPress={() => setSearch('')} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                <Pressable
                  style={styles.newPill}
                  onPress={() => setCustomModalVisible(true)}
                >
                  <Ionicons name="add" size={17} color={colors.primary} />
                  <Text style={styles.newPillText}>Nuevo</Text>
                </Pressable>
              </View>
            </ResponsiveFrame>
          </View>

          <FlatList
            data={filteredProducts}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.listContent,
              {
                paddingHorizontal: horizontalPadding,
                paddingBottom: cartItems.length > 0 ? 112 + bottomSafe : 36 + bottomSafe,
              },
            ]}
            ListHeaderComponent={
              <ResponsiveFrame style={styles.listHeaderBlock}>
                {/* Light borderless category chips inside scroll */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsScroll}
                >
                  {CATEGORY_CHIPS.map((c) => {
                    const active = category === c.key;
                    return (
                      <Pressable
                        key={c.key}
                        style={[styles.catChip, active && styles.catChipActive]}
                        onPress={() => setCategory(c.key)}
                      >
                        <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                          {c.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Usados recientemente shelf */}
                {showRecentShelf ? (
                  <View style={styles.recentSection}>
                    <Text style={styles.shelfLabel}>Usados recientemente</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.recentRow}
                    >
                      {recentProducts.map((item) => {
                        const minP = getMinPrice(item, priceTier);
                        const count = cartCountByProduct.get(item.id) ?? 0;
                        return (
                          <Pressable
                            key={`recent-${item.id}`}
                            style={[styles.recentCard, shadows.card]}
                            onPress={() => openQuickAdd(item)}
                          >
                            <Text style={styles.recentName} numberOfLines={2}>
                              {item.name}
                            </Text>
                            <View style={styles.recentBottom}>
                              <Text style={styles.recentPriceWrap}>
                                {minP ? (
                                  <>
                                    <Text style={styles.desdeLabel}>Desde </Text>
                                    <Text style={styles.priceMonoSmall}>${minP.toFixed(2)}</Text>
                                  </>
                                ) : (
                                  <Text style={styles.desdeLabel}>Ver tamaños</Text>
                                )}
                              </Text>
                              <View
                                style={[
                                  styles.miniPlus,
                                  count > 0 && styles.miniPlusAdded,
                                ]}
                              >
                                {count > 0 ? (
                                  <Text style={styles.miniPlusCount}>{count}</Text>
                                ) : (
                                  <Ionicons name="add" size={16} color={colors.text} />
                                )}
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}

                <Text style={styles.shelfLabel}>
                  Catálogo ({filteredProducts.length})
                </Text>
              </ResponsiveFrame>
            }
            ListEmptyComponent={
              <ResponsiveFrame>
                <View style={[styles.emptyCard, shadows.card]}>
                  <Text style={styles.emptyTitle}>Sin coincidencias.</Text>
                  <Text style={styles.emptyText}>
                    Prueba otro nombre o agrega el producto fuera del catálogo.
                  </Text>
                  <Pressable
                    style={styles.emptyBtn}
                    onPress={() => setCustomModalVisible(true)}
                  >
                    <Text style={styles.emptyBtnText}>Crear producto</Text>
                  </Pressable>
                </View>
              </ResponsiveFrame>
            }
            renderItem={({ item }) => {
              const catMeta = getCategoryMeta(item.category);
              const minPrice = getMinPrice(item, priceTier);
              const inCartCount = cartCountByProduct.get(item.id) ?? 0;
              const uType: UnitType =
                item.unitType === 'g' ? 'g' : item.unitType === 'u' ? 'u' : 'ml';
              return (
                <ResponsiveFrame>
                  <Pressable
                    style={[
                      styles.productCard,
                      shadows.card,
                      inCartCount > 0 && styles.productCardInCart,
                    ]}
                    onPress={() => openQuickAdd(item)}
                  >
                    <View style={styles.productMain}>
                      <View style={styles.nameRow}>
                        <View style={[styles.catDot, { backgroundColor: catMeta.color }]} />
                        <Text style={styles.productName} numberOfLines={1}>
                          {item.name}
                        </Text>
                      </View>
                      {item.activeIngredient ? (
                        <Text style={styles.ingredient} numberOfLines={1}>
                          {item.activeIngredient}
                        </Text>
                      ) : null}
                      <View style={styles.metaRow}>
                        <UnitBadge unitType={uType} />
                        {minPrice ? (
                          <Text style={styles.priceWrap}>
                            <Text style={styles.desdeLabel}>Desde </Text>
                            <Text style={styles.priceMono}>${minPrice.toFixed(2)}</Text>
                          </Text>
                        ) : (
                          <Text style={styles.desdeLabel}>
                            {item.variants.length}{' '}
                            {item.variants.length === 1 ? 'tamaño' : 'tamaños'}
                          </Text>
                        )}
                      </View>
                    </View>

                    <View
                      style={[
                        styles.addCircle,
                        inCartCount > 0 && styles.addCircleAdded,
                      ]}
                    >
                      {inCartCount > 0 ? (
                        <Text style={[styles.inCartText, tabularNums]}>{inCartCount}</Text>
                      ) : (
                        <Ionicons name="add" size={19} color={colors.text} />
                      )}
                    </View>
                  </Pressable>
                </ResponsiveFrame>
              );
            }}
          />

          {/* Floating Dark-Ink Cart Bar */}
          {cartItems.length > 0 ? (
            <View
              pointerEvents="box-none"
              style={[
                styles.cartWrap,
                { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.xs },
              ]}
            >
              <ResponsiveFrame>
                <Pressable
                  style={[styles.cartBar, shadows.floating]}
                  onPress={() => setCheckoutVisible(true)}
                >
                  <View style={styles.cartLeft}>
                    <View style={styles.cartBadge}>
                      <Text style={[styles.cartBadgeText, tabularNums]}>
                        {cartItems.length}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.cartTitle}>
                        {useTanks
                          ? `${safeTanks} ${safeTanks === 1 ? 'tanque' : 'tanques'} · ${cartItems.length} ${cartItems.length === 1 ? 'prod.' : 'prods.'}`
                          : `Compra suelta · ${cartItems.length} ${cartItems.length === 1 ? 'producto' : 'productos'}`}
                      </Text>
                      <Text style={[styles.cartTotal, tabularNums]}>
                        {formatMoney(cartTotal)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cartAction}>
                    <Text style={styles.cartActionText}>Revisar</Text>
                    <Ionicons name="arrow-forward" size={16} color={colors.surface} />
                  </View>
                </Pressable>
              </ResponsiveFrame>
            </View>
          ) : null}
        </>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.otherContent,
              { paddingHorizontal: horizontalPadding, paddingBottom: 40 + bottomSafe },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <ResponsiveFrame style={styles.otherFrame}>
              <View style={[styles.otherCard, shadows.card]}>
                <Text style={styles.otherTitle}>Registrar gasto</Text>
                <Text style={styles.otherSub}>
                  Para mano de obra, transporte, riego o cualquier gasto sin producto.
                </Text>

                <Text style={styles.fieldLabel}>¿En qué se gastó? *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej. Mano de obra, transporte"
                  placeholderTextColor={colors.textMuted}
                  value={expenseLabel}
                  onChangeText={setExpenseLabel}
                />

                <Text style={styles.fieldLabel}>Monto total ($) *</Text>
                <TextInput
                  style={[styles.input, tabularNums]}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  value={expenseCost}
                  onChangeText={setExpenseCost}
                />

                <Text style={styles.fieldLabel}>Nota (opcional)</Text>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  multiline
                  placeholder="Detalles adicionales…"
                  placeholderTextColor={colors.textMuted}
                  value={expenseNotes}
                  onChangeText={setExpenseNotes}
                />

                {expenseError ? <Text style={styles.errorText}>{expenseError}</Text> : null}

                <Pressable
                  style={[styles.otherSaveBtn, shadows.floating]}
                  onPress={handleSaveOtherExpense}
                >
                  <Ionicons name="checkmark" size={18} color={colors.surface} />
                  <Text style={styles.otherSaveText}>Guardar gasto</Text>
                </Pressable>
              </View>
            </ResponsiveFrame>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <QuickAddProductSheet
        visible={Boolean(quickProduct)}
        product={quickProduct}
        useTanks={useTanks}
        tanksCount={useTanks ? safeTanks : 1}
        defaultPriceTier={priceTier}
        initialDraft={quickDraft}
        isEditingCartItem={quickEditingCart}
        onClose={() => {
          setQuickProduct(null);
          setQuickDraft(null);
          setQuickEditingCart(false);
        }}
        onConfirm={handleConfirmQuickAdd}
      />

      <CartCheckoutSheet
        visible={checkoutVisible}
        items={cartItems}
        useTanks={useTanks}
        tanksCount={tanksCount}
        tankCapacity={tankCapacity}
        appTitle={appTitle}
        notes={notes}
        error={checkoutError}
        onChangeUseTanks={handleToggleUseTanks}
        onChangeTanksCount={setTanksCount}
        onChangeTankCapacity={handleChangeCapacity}
        onChangeTitle={setAppTitle}
        onChangeNotes={setNotes}
        onEditItem={handleEditCartItem}
        onRemoveItem={handleRemoveCartItem}
        onClose={() => setCheckoutVisible(false)}
        onConfirmSave={handleConfirmSaveCart}
        onShareRecipe={handleShareCartRecipe}
        sharing={sharingRecipe}
      />

      {user ? (
        <CustomProductModal
          visible={customModalVisible}
          userId={user.id}
          initialName={search}
          onClose={() => setCustomModalVisible(false)}
          onCreated={handleCustomCreated}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  headerActionPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  headerActionText: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.text,
  },
  stickyTop: {
    backgroundColor: colors.surface,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#E3DED2',
  },
  stickyInner: { gap: spacing.sm },
  contextBar: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  contextLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  contextMuted: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textMuted,
  },
  contextStrong: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    color: colors.text,
  },
  capChip: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  capChipText: {
    fontFamily: fonts.monoBold,
    fontSize: 11,
    color: colors.textSecondary,
  },
  contextRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniStepCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitchTap: {
    paddingLeft: 4,
  },
  contextSwitchText: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.primary,
  },
  searchRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  searchWrap: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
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
  newPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.accentSoft,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
  },
  newPillText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  listContent: { paddingTop: spacing.md, gap: spacing.sm },
  listHeaderBlock: { gap: spacing.md, marginBottom: spacing.xs },
  chipsScroll: { gap: 6 },
  catChip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
  },
  catChipActive: { backgroundColor: colors.text },
  catChipText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  catChipTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  recentSection: { gap: spacing.sm },
  shelfLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  recentRow: { gap: spacing.sm },
  recentCard: {
    width: 148,
    minHeight: 88,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  recentName: { fontFamily: fonts.sansBold, fontSize: 13, lineHeight: 17, color: colors.text },
  recentBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  recentPriceWrap: { flex: 1 },
  desdeLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted },
  priceMonoSmall: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.text },
  priceMono: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.text },
  miniPlus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPlusAdded: { backgroundColor: colors.primary },
  miniPlusCount: { fontFamily: fonts.monoBold, fontSize: 11, color: colors.surface },
  productCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  productCardInCart: {
    borderColor: colors.primary,
    backgroundColor: '#FAFDFB',
  },
  productMain: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  catDot: { width: 7, height: 7, borderRadius: 4 },
  productName: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text, flexShrink: 1 },
  ingredient: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  priceWrap: { flexShrink: 1 },
  addCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircleAdded: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  inCartText: { fontSize: 13, color: colors.surface },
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
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  emptyBtn: {
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginTop: spacing.xs,
  },
  emptyBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 14 },
  cartWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.sm,
  },
  cartBar: {
    minHeight: 62,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cartLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cartBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: { fontSize: 14, color: colors.surface },
  cartTitle: { fontFamily: fonts.sansMedium, fontSize: 11, color: 'rgba(243,241,235,0.72)' },
  cartTotal: { fontSize: 17, color: colors.surface },
  cartAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(243,241,235,0.14)',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  cartActionText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.surface },
  otherContent: { paddingTop: spacing.md },
  otherFrame: { gap: spacing.md },
  otherCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
  },
  otherTitle: { fontFamily: fonts.serif, fontSize: 30, color: colors.text },
  otherSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, marginTop: -8 },
  fieldLabel: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textSecondary, marginBottom: -4 },
  input: {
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
  notesInput: { minHeight: 74, paddingTop: spacing.sm, textAlignVertical: 'top' },
  errorText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.danger },
  otherSaveBtn: {
    minHeight: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  otherSaveText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.surface },
});
