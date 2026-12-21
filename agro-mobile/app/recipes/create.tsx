import React, { useEffect, useMemo, useState } from 'react';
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
import { useRouter } from 'expo-router';
import {
  QuickAddProductSheet,
  type CartItemDraft,
} from '../../src/components/QuickAddProductSheet';
import { AnimatedPressable } from '../../src/components/Motion';
import { UnitBadge } from '../../src/components/UnitBadge';
import { listCatalogProducts, type ProductWithVariants } from '../../src/db/repositories';
import {
  createSharedRecipe,
  listMyRecipes,
  type SharedRecipe,
} from '../../src/lib/api';
import {
  calculateTankProductCuadre,
  formatMoney,
  formatPackageBreakdown,
  normalizeDecimalInput,
} from '../../src/lib/cuadre';
import { getRecipeShareUrl, shareRecipeLink } from '../../src/lib/shareRecipe';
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
] as const;

export default function CreateRecipeScreen() {
  const router = useRouter();
  const { horizontalPadding, bottomSafe } = useResponsive();

  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [cropType, setCropType] = useState('');
  const [areaValue, setAreaValue] = useState('');
  const [tanksText, setTanksText] = useState('5');
  const [tankCapacity, setTankCapacity] = useState<'20' | '200'>('200');
  const [notes, setNotes] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [cartItems, setCartItems] = useState<CartItemDraft[]>([]);
  const [quickProduct, setQuickProduct] = useState<ProductWithVariants | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRecipe, setCreatedRecipe] = useState<SharedRecipe | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [myRecipes, setMyRecipes] = useState<SharedRecipe[]>([]);

  useEffect(() => {
    listMyRecipes()
      .then((res) => setMyRecipes(res.recipes))
      .catch(() => {
        // ignore offline
      });
  }, []);

  const allProducts = useMemo(() => listCatalogProducts({}), []);
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.activeIngredient ?? '').toLowerCase().includes(q)
      );
    });
  }, [allProducts, category, search]);

  const safeTanks = useMemo(() => {
    const n = Number(normalizeDecimalInput(tanksText));
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [tanksText]);

  const totalEstimate = useMemo(() => {
    let total = 0;
    for (const item of cartItems) {
      try {
        const calc = calculateTankProductCuadre(
          item.inputMode === 'packages'
            ? {
                inputMode: 'packages',
                tanksCount: safeTanks,
                variantSize: item.variantSize,
                unitPrice: item.unitPrice,
                packagesUsed: item.value,
              }
            : item.inputMode === 'total'
              ? {
                  inputMode: 'total',
                  tanksCount: safeTanks,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  totalQuantity: item.value,
                }
              : {
                  inputMode: 'per_tank',
                  tanksCount: safeTanks,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  dosePerTank: item.value,
                }
        );
        total += Number(calc.totalCost);
      } catch {
        // ignore invalid line
      }
    }
    return total.toFixed(2);
  }, [cartItems, safeTanks]);

  const handleConfirmQuickAdd = (draft: CartItemDraft) => {
    setCartItems((prev) => {
      const idx = prev.findIndex((i) => i.localKey === draft.localKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = draft;
        return next;
      }
      return [...prev, draft];
    });
    setQuickProduct(null);
  };

  const handleCreate = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Escribe un título para tu lista (ej. Recomendación Papa).');
      return;
    }
    if (cartItems.length === 0) {
      setError('Agrega al menos un producto.');
      return;
    }

    const itemsPayload = cartItems.map((item) => {
      let dosePerTank = Number(item.value) || 1;
      if (item.inputMode !== 'per_tank') {
        try {
          const calc = calculateTankProductCuadre(
            item.inputMode === 'packages'
              ? {
                  inputMode: 'packages',
                  tanksCount: safeTanks,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  packagesUsed: item.value,
                }
              : {
                  inputMode: 'total',
                  tanksCount: safeTanks,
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

    const parsedArea = Number(normalizeDecimalInput(areaValue));

    setSubmitting(true);
    try {
      const res = await createSharedRecipe({
        title: title.trim(),
        location: location.trim() || null,
        cropType: cropType.trim() || null,
        areaValue: Number.isFinite(parsedArea) && parsedArea > 0 ? parsedArea : null,
        areaUnit: Number.isFinite(parsedArea) && parsedArea > 0 ? 'ha' : null,
        tanksCount: safeTanks,
        tankCapacityLiters: Number(tankCapacity),
        notes: notes.trim() || null,
        items: itemsPayload,
      });
      setCreatedRecipe(res.recipe);
      setMyRecipes((prev) => [res.recipe, ...prev]);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (/failed to fetch|network request failed|networkerror/i.test(rawMsg)) {
        setError('Necesitas conexión a internet para generar el enlace compartible.');
      } else {
        setError(rawMsg || 'No se pudo generar el enlace.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareNow = async (recipe: SharedRecipe) => {
    try {
      const result = await shareRecipeLink(recipe);
      if (result === 'cancelled') return;
      setShareFeedback(result === 'copied' ? '¡Enlace copiado!' : 'Lista compartida.');
      setTimeout(() => setShareFeedback(null), 2400);
    } catch {
      setShareFeedback('No se pudo compartir.');
    }
  };

  return (
    <View style={styles.screen}>
      <FlatList
        data={filteredProducts.slice(0, 60)}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          { paddingHorizontal: horizontalPadding, paddingBottom: 120 + bottomSafe },
        ]}
        ListHeaderComponent={
          <ResponsiveFrame style={styles.headerBlock}>
            <View style={[styles.formCard, shadows.card]}>
              <Text style={styles.sectionEyebrow}>DATOS DE LA LISTA</Text>
              <TextInput
                style={styles.input}
                placeholder="Título (ej. Recomendación Papa 2 ha)"
                placeholderTextColor={colors.textMuted}
                value={title}
                onChangeText={setTitle}
              />
              <View style={styles.twoCol}>
                <TextInput
                  style={[styles.input, styles.col]}
                  placeholder="Lugar (ej. Carchi)"
                  placeholderTextColor={colors.textMuted}
                  value={location}
                  onChangeText={setLocation}
                />
                <TextInput
                  style={[styles.input, styles.col]}
                  placeholder="Cultivo (ej. Papa)"
                  placeholderTextColor={colors.textMuted}
                  value={cropType}
                  onChangeText={setCropType}
                />
              </View>
              <View style={styles.twoCol}>
                <TextInput
                  style={[styles.input, styles.col]}
                  keyboardType="decimal-pad"
                  placeholder="Hectáreas (opc.)"
                  placeholderTextColor={colors.textMuted}
                  value={areaValue}
                  onChangeText={setAreaValue}
                />
                <Pressable
                  style={[styles.capPill, styles.col]}
                  onPress={() => setTankCapacity((prev) => (prev === '200' ? '20' : '200'))}
                >
                  <Text style={styles.capPillText}>{tankCapacity} L / tanque</Text>
                </Pressable>
              </View>
              <View style={styles.tankRow}>
                <Text style={styles.tankLabel}>Tanques base</Text>
                <View style={styles.stepper}>
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() => setTanksText(String(Math.max(1, safeTanks - 1)))}
                  >
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </Pressable>
                  <TextInput
                    style={[styles.tankVal, tabularNums]}
                    keyboardType="decimal-pad"
                    value={tanksText}
                    onChangeText={setTanksText}
                  />
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() => setTanksText(String(safeTanks + 1))}
                  >
                    <Ionicons name="add" size={16} color={colors.text} />
                  </Pressable>
                </View>
              </View>
              <TextInput
                style={[styles.input, styles.notesInput]}
                multiline
                placeholder="Indicaciones opcionales (ej. aplicar en la mañana)"
                placeholderTextColor={colors.textMuted}
                value={notes}
                onChangeText={setNotes}
              />
            </View>

            {cartItems.length > 0 ? (
              <View style={[styles.selectedCard, shadows.card]}>
                <Text style={styles.sectionEyebrow}>
                  PRODUCTOS INCLUIDOS ({cartItems.length}) · {safeTanks}{' '}
                  {safeTanks === 1 ? 'tanque' : 'tanques'}
                </Text>
                {cartItems.map((item) => {
                  let subtotal = '0.00';
                  let packagesHeadline = item.variantLabel;
                  let equationLine = `${item.value} ${item.unitType}${item.inputMode === 'per_tank' ? '/tanque' : ''}`;
                  try {
                    const calc = calculateTankProductCuadre(
                      item.inputMode === 'packages'
                        ? {
                            inputMode: 'packages',
                            tanksCount: safeTanks,
                            variantSize: item.variantSize,
                            unitPrice: item.unitPrice,
                            packagesUsed: item.value,
                          }
                        : item.inputMode === 'total'
                          ? {
                              inputMode: 'total',
                              tanksCount: safeTanks,
                              variantSize: item.variantSize,
                              unitPrice: item.unitPrice,
                              totalQuantity: item.value,
                            }
                          : {
                              inputMode: 'per_tank',
                              tanksCount: safeTanks,
                              variantSize: item.variantSize,
                              unitPrice: item.unitPrice,
                              dosePerTank: item.value,
                            }
                    );
                    subtotal = calc.totalCost;
                    const breakdown = formatPackageBreakdown({
                      packagesUsed: calc.packagesUsed,
                      variantLabel: item.variantLabel,
                      variantSize: item.variantSize,
                      unitType: item.unitType,
                      dosePerTank: calc.dosePerTank,
                      tanksCount: safeTanks,
                      totalQuantity: calc.totalQuantity,
                      isPerTank: true,
                    });
                    packagesHeadline = breakdown.packagesHeadline;
                    equationLine = breakdown.equationLine;
                  } catch {
                    // keep fallback labels
                  }

                  return (
                    <View key={item.localKey} style={styles.selRow}>
                      <View style={styles.selInfo}>
                        <View style={styles.selTopRow}>
                          <Text style={styles.selName} numberOfLines={1}>
                            {item.productName}
                          </Text>
                          <Text style={[styles.selCost, tabularNums]}>
                            {formatMoney(subtotal)}
                          </Text>
                        </View>
                        <View style={styles.pkgPill}>
                          <Text style={styles.pkgPillText}>{packagesHeadline}</Text>
                        </View>
                        <Text style={[styles.selMeta, tabularNums]}>{equationLine}</Text>
                      </View>
                      <Pressable
                        onPress={() =>
                          setCartItems((prev) => prev.filter((x) => x.localKey !== item.localKey))
                        }
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={17} color={colors.danger} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {myRecipes.length > 0 ? (
              <View style={styles.recentWrap}>
                <Text style={styles.sectionEyebrow}>ENVIADAS RECIENTEMENTE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
                  {myRecipes.slice(0, 8).map((r) => (
                    <Pressable
                      key={r.id}
                      style={styles.recentChip}
                      onPress={() => setCreatedRecipe(r)}
                    >
                      <Text style={styles.recentChipTitle} numberOfLines={1}>
                        {r.title}
                      </Text>
                      <Text style={[styles.recentChipCode, tabularNums]}>
                        {r.code} · {r.tanksCount} tqe
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Buscar producto del catálogo…"
                placeholderTextColor={colors.textMuted}
                value={search}
                onChangeText={setSearch}
              />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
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
          </ResponsiveFrame>
        }
        renderItem={({ item }) => {
          const catMeta = getCategoryMeta(item.category);
          return (
            <ResponsiveFrame>
              <Pressable
                style={[styles.prodRow, shadows.card]}
                onPress={() => setQuickProduct(item)}
              >
                <View style={styles.prodInfo}>
                  <View style={styles.prodNameRow}>
                    <View style={[styles.catDot, { backgroundColor: catMeta.color }]} />
                    <Text style={styles.prodName} numberOfLines={1}>
                      {item.name}
                    </Text>
                  </View>
                  <UnitBadge
                    unitType={
                      item.unitType === 'g' ? 'g' : item.unitType === 'u' ? 'u' : 'ml'
                    }
                  />
                </View>
                <View style={styles.addCircle}>
                  <Ionicons name="add" size={18} color={colors.text} />
                </View>
              </Pressable>
            </ResponsiveFrame>
          );
        }}
      />

      {/* Bottom Sticky CTA */}
      <View
        style={[
          styles.footerWrap,
          { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.md },
        ]}
      >
        <ResponsiveFrame>
          <AnimatedPressable
            style={[styles.createBtn, shadows.floating]}
            onPress={handleCreate}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color={colors.surface} />
            ) : (
              <>
                <Ionicons name="link-outline" size={19} color={colors.surface} />
                <Text style={styles.createBtnText}>
                  Generar lista compartible
                  {cartItems.length > 0 ? ` · ${formatMoney(totalEstimate)}` : ''}
                </Text>
              </>
            )}
          </AnimatedPressable>
        </ResponsiveFrame>
      </View>

      <QuickAddProductSheet
        visible={Boolean(quickProduct)}
        product={quickProduct}
        useTanks={true}
        tanksCount={safeTanks}
        defaultPriceTier="pvp"
        onClose={() => setQuickProduct(null)}
        onConfirm={handleConfirmQuickAdd}
      />

      {/* Success Share Modal */}
      <Modal
        visible={Boolean(createdRecipe)}
        transparent
        animationType="fade"
        onRequestClose={() => setCreatedRecipe(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setCreatedRecipe(null)} />
          {createdRecipe ? (
            <View style={[styles.modalCard, shadows.floating]}>
              <View style={styles.okCircle}>
                <Ionicons name="checkmark" size={26} color={colors.primary} />
              </View>
              <Text style={styles.modalTitle}>¡Lista lista para compartir!</Text>
              <Text style={styles.modalSub}>
                Quien abra este enlace podrá probar otros tanques gratis y restablecer tus dosis
                originales.
              </Text>
              <View style={styles.linkBox}>
                <Text style={[styles.codeText, tabularNums]}>{createdRecipe.code}</Text>
                <Text style={styles.urlText} numberOfLines={1}>
                  {getRecipeShareUrl(createdRecipe.code)}
                </Text>
              </View>
              {shareFeedback ? <Text style={styles.feedbackText}>{shareFeedback}</Text> : null}
              <Pressable
                style={styles.shareNowBtn}
                onPress={() => void handleShareNow(createdRecipe)}
              >
                <Ionicons name="share-social-outline" size={18} color={colors.surface} />
                <Text style={styles.shareNowText}>Compartir / Copiar enlace</Text>
              </Pressable>
              <Pressable
                style={styles.previewBtn}
                onPress={() => {
                  const c = createdRecipe.code;
                  setCreatedRecipe(null);
                  router.push(`/r/${c}`);
                }}
              >
                <Text style={styles.previewBtnText}>Abrir vista previa</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  listContent: { gap: spacing.xs, paddingTop: spacing.sm },
  headerBlock: { gap: spacing.md, marginBottom: spacing.xs },
  formCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  sectionEyebrow: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: colors.textMuted,
  },
  input: {
    fontFamily: fonts.sans,
    minHeight: 44,
    minWidth: 0,
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  notesInput: { minHeight: 58, paddingTop: spacing.sm, textAlignVertical: 'top' },
  twoCol: { flexDirection: 'row', gap: spacing.sm, width: '100%' },
  col: { flex: 1, minWidth: 0 },
  capPill: {
    minHeight: 44,
    minWidth: 0,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  capPillText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  tankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 2,
  },
  tankLabel: { flex: 1, minWidth: 0, fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tankVal: {
    width: 50,
    minWidth: 50,
    maxWidth: 58,
    height: 36,
    fontSize: 16,
    textAlign: 'center',
    color: colors.text,
    paddingHorizontal: 4,
  },
  selectedCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    padding: spacing.md,
    gap: spacing.xs,
  },
  selRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  selInfo: { flex: 1, minWidth: 0, gap: 4 },
  selTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  selName: { flex: 1, fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  selCost: { fontSize: 13, color: colors.text },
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
  selMeta: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted },
  recentWrap: { gap: spacing.xs },
  recentChip: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: 180,
  },
  recentChipTitle: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.text },
  recentChipCode: { fontSize: 11, color: colors.primary },
  errorText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.danger },
  searchWrap: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
  },
  searchInput: { fontFamily: fonts.sans, flex: 1, minWidth: 0, fontSize: 16, color: colors.text },
  chipsRow: { gap: spacing.xs },
  catChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  catChipText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  catChipTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  prodRow: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  prodInfo: { flex: 1, gap: 4 },
  prodNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catDot: { width: 7, height: 7, borderRadius: 4 },
  prodName: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text, flex: 1 },
  addCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(243, 241, 235, 0.95)',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  createBtn: {
    minHeight: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  createBtnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.surface },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(17, 21, 19, 0.45)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
  },
  okCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontFamily: fonts.serif, fontSize: 28, color: colors.text, textAlign: 'center' },
  modalSub: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  linkBox: {
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  codeText: { fontSize: 20, color: colors.primary, letterSpacing: 2 },
  urlText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  feedbackText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  shareNowBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  shareNowText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.surface },
  previewBtn: { paddingVertical: 6 },
  previewBtnText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
});
