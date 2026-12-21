import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Decimal } from 'decimal.js';
import { BrandMark } from '../../src/components/BrandMark';
import { AnimatedPressable, FadeSlideIn, ScreenFadeView } from '../../src/components/Motion';
import {
  createCrop,
  createTankApplication,
  listCatalogProducts,
  listCropsWithTotals,
  type CropWithTotals,
  type ProductWithVariants,
} from '../../src/db/repositories';
import { fetchPublicRecipe, type SharedRecipe } from '../../src/lib/api';
import {
  calculateTankProductCuadre,
  findBetterPresentationOption,
  formatMoney,
  formatPackageBreakdown,
  normalizeDecimalInput,
  type UnitType,
} from '../../src/lib/cuadre';
import { shareRecipeLink } from '../../src/lib/shareRecipe';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing, tabularNums } from '../../src/theme/tokens';

interface InteractiveItemState {
  id: string;
  checked: boolean;
  dosePerTank: number;
  variantOverride?: {
    productVariantId: string;
    variantLabel: string;
    variantSize: number;
    unitPrice: number;
  };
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

export default function PublicRecipeScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { horizontalPadding, topSafe, bottomSafe, modalBottomSafe } = useResponsive();
  const { session, offlineAuthorized, user, profile, setPendingReturnPath, refreshPendingCount } =
    useAuthStore();

  const [recipe, setRecipe] = useState<SharedRecipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tanksText, setTanksText] = useState('1');
  const [itemsState, setItemsState] = useState<InteractiveItemState[]>([]);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Modal para guardar en siembra (usuarios autenticados y aprobados)
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [crops, setCrops] = useState<CropWithTotals[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const catalogById = useMemo(() => {
    const map = new Map<string, ProductWithVariants>();
    const mapByName = new Map<string, ProductWithVariants>();
    try {
      for (const p of listCatalogProducts({})) {
        map.set(p.id, p);
        mapByName.set(p.name.trim().toLowerCase(), p);
      }
    } catch {
      // ignore if DB not initialized
    }
    return { byId: map, byName: mapByName };
  }, []);

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(session || offlineAuthorized ? '/(tabs)/crops' : '/(auth)/login');
  };

  const initFromRecipe = useCallback((r: SharedRecipe) => {
    setTanksText(String(r.tanksCount));
    setItemsState(
      r.items.map((item) => ({
        id: item.id,
        checked: true,
        dosePerTank: item.dosePerTank,
      }))
    );
  }, []);

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetchPublicRecipe(code)
      .then((res) => {
        if (!active) return;
        setRecipe(res.recipe);
        initFromRecipe(res.recipe);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar esta lista compartida.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code, initFromRecipe]);

  const safeTanks = useMemo(() => {
    const n = Number(normalizeDecimalInput(tanksText));
    return Number.isFinite(n) && n > 0 ? n : recipe?.tanksCount ?? 1;
  }, [tanksText, recipe]);

  const stateMap = useMemo(() => {
    const m = new Map<string, InteractiveItemState>();
    for (const s of itemsState) m.set(s.id, s);
    return m;
  }, [itemsState]);

  const isModified = useMemo(() => {
    if (!recipe) return false;
    if (Math.abs(safeTanks - recipe.tanksCount) > 0.001) return true;
    for (const item of recipe.items) {
      const s = stateMap.get(item.id);
      if (!s) continue;
      if (!s.checked) return true;
      if (Math.abs(s.dosePerTank - item.dosePerTank) > 0.001) return true;
      if (s.variantOverride) return true;
    }
    return false;
  }, [recipe, safeTanks, stateMap]);

  const rows = useMemo(() => {
    if (!recipe) return [];
    return recipe.items.map((item) => {
      const st = stateMap.get(item.id) ?? {
        id: item.id,
        checked: true,
        dosePerTank: item.dosePerTank,
      };
      const effVariantId = st.variantOverride?.productVariantId ?? item.productVariantId;
      const effVariantLabel = st.variantOverride?.variantLabel ?? item.variantLabel;
      const effVariantSize = st.variantOverride?.variantSize ?? item.variantSize;
      const effUnitPrice = st.variantOverride?.unitPrice ?? item.unitPrice;
      const catalogProd =
        (item.productId ? catalogById.byId.get(item.productId) : undefined) ??
        catalogById.byName.get(item.productName.trim().toLowerCase());

      try {
        const calc = calculateTankProductCuadre({
          inputMode: 'per_tank',
          tanksCount: safeTanks,
          variantSize: effVariantSize,
          unitPrice: effUnitPrice,
          dosePerTank: st.dosePerTank,
        });
        const suggestion = catalogProd
          ? findBetterPresentationOption({
              currentVariantId: effVariantId,
              currentVariantSize: effVariantSize,
              currentUnitPrice: effUnitPrice,
              totalQuantity: Number(calc.totalQuantity),
              unitType: item.unitType,
              variants: catalogProd.variants,
            })
          : null;
        return {
          item,
          state: st,
          effVariantId,
          effVariantLabel,
          effVariantSize,
          effUnitPrice,
          totalQuantity: calc.totalQuantity,
          packagesUsed: Number(calc.packagesUsed),
          subtotal: Number(calc.totalCost),
          suggestion,
        };
      } catch {
        return {
          item,
          state: st,
          effVariantId,
          effVariantLabel,
          effVariantSize,
          effUnitPrice,
          totalQuantity: '0',
          packagesUsed: 0,
          subtotal: 0,
          suggestion: null,
        };
      }
    });
  }, [recipe, stateMap, safeTanks, catalogById]);

  const totals = useMemo(() => {
    let grand = new Decimal(0);
    let activeCount = 0;
    for (const r of rows) {
      if (!r.state.checked) continue;
      grand = grand.plus(new Decimal(r.subtotal));
      activeCount += 1;
    }
    const perTank = safeTanks > 0 ? grand.div(new Decimal(safeTanks)).toFixed(2) : '0.00';
    return {
      grandTotal: grand.toFixed(2),
      perTank,
      activeCount,
    };
  }, [rows, safeTanks]);

  const handleReset = () => {
    if (!recipe) return;
    initFromRecipe(recipe);
  };

  const stepTanks = (delta: -1 | 1) => {
    const next = Math.max(0.5, Math.round((safeTanks + delta) * 10) / 10);
    setTanksText(String(next));
  };

  const toggleItem = (id: string) => {
    setItemsState((prev) => prev.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)));
  };

  const stepDose = (id: string, unitType: UnitType, deltaDir: -1 | 1) => {
    const step = unitType === 'u' ? 1 : 25;
    setItemsState((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next = Math.max(
          unitType === 'u' ? 1 : 1,
          Math.round((s.dosePerTank + deltaDir * step) * 100) / 100
        );
        return { ...s, dosePerTank: next };
      })
    );
  };

  const handleShare = async () => {
    if (!recipe) return;
    try {
      const outcome = await shareRecipeLink(recipe);
      if (outcome === 'cancelled') return;
      setShareFeedback(outcome === 'copied' ? 'Enlace copiado.' : 'Lista compartida.');
      setTimeout(() => setShareFeedback(null), 2600);
    } catch {
      setShareFeedback('No se pudo compartir.');
    }
  };

  const applyVariantSuggestion = (
    itemId: string,
    suggestion: {
      altVariantId: string;
      altVariantLabel: string;
      altVariantSize: number;
      altUnitPrice: number;
    }
  ) => {
    setItemsState((prev) =>
      prev.map((s) =>
        s.id === itemId
          ? {
              ...s,
              variantOverride: {
                productVariantId: suggestion.altVariantId,
                variantLabel: suggestion.altVariantLabel,
                variantSize: suggestion.altVariantSize,
                unitPrice: suggestion.altUnitPrice,
              },
            }
          : s
      )
    );
  };

  const isApprovedUser = Boolean(session && user && (!profile || profile.approvalStatus === 'approved'));

  const handleOpenSaveFlow = () => {
    if (!recipe) return;
    if (!isApprovedUser || !user) {
      setPendingReturnPath(`/r/${recipe.code}`);
      router.push({
        pathname: '/welcome-save',
        params: {
          type: 'recipe',
          code: recipe.code,
          title: recipe.title,
        },
      });
      return;
    }
    setCrops(listCropsWithTotals(user.id));
    setSaveModalOpen(true);
  };

  const saveIntoCrop = (cropId: string) => {
    if (!user || !recipe) return;
    const selectedItems = rows.filter((r) => r.state.checked);
    if (selectedItems.length === 0) return;

    createTankApplication(user.id, cropId, {
      title: recipe.title,
      tanksCount: String(safeTanks),
      tankCapacityLiters: String(recipe.tankCapacityLiters),
      notes: recipe.notes ? `${recipe.notes}\n(Receta de ${recipe.authorName})` : `Receta de ${recipe.authorName}`,
      items: selectedItems.map((r) => ({
        productId: r.item.productId,
        productVariantId: r.effVariantId,
        productNameSnapshot: r.item.productName,
        unitType: r.item.unitType,
        variantSize: String(r.effVariantSize),
        unitPrice: String(r.effUnitPrice),
        inputMode: 'per_tank',
        value: String(r.state.dosePerTank),
      })),
    });
    refreshPendingCount();
    setSaveModalOpen(false);
    setSavedNotice('Lista guardada en tu siembra.');
    setTimeout(() => {
      router.push(`/crops/${cropId}`);
    }, 450);
  };

  const createCropAndSave = () => {
    if (!user || !recipe) return;
    const created = createCrop(user.id, {
      name: recipe.title,
      projectType: 'siembra',
      location: recipe.location,
      cropType: recipe.cropType,
      areaValue: recipe.areaValue != null ? String(recipe.areaValue) : null,
      areaUnit: recipe.areaUnit ?? 'ha',
    });
    saveIntoCrop(created.id);
  };

  if (loading) {
    return (
      <View style={styles.centerScreen}>
        <BrandMark size="md" />
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.md }} />
        <Text style={styles.loadingText}>Cargando lista interactiva…</Text>
      </View>
    );
  }

  if (error || !recipe) {
    return (
      <View style={[styles.centerScreen, { paddingHorizontal: horizontalPadding }]}>
        <BrandMark size="md" />
        <Text style={styles.errorTitle}>Enlace no disponible</Text>
        <Text style={styles.errorBody}>
          {error ?? 'Esta receta no existe o fue eliminada.'}
        </Text>
        <Pressable
          style={styles.backHomeBtn}
          onPress={() => router.replace(session ? '/(tabs)/crops' : '/(auth)/login')}
        >
          <Text style={styles.backHomeText}>{session ? 'Ir a mis siembras' : 'Entrar a Brote'}</Text>
        </Pressable>
      </View>
    );
  }

  const contextPills = [
    recipe.cropType,
    recipe.areaValue ? `${recipe.areaValue} ${recipe.areaUnit ?? 'ha'}` : null,
    recipe.location,
  ].filter((x): x is string => Boolean(x));

  return (
    <ScreenFadeView style={styles.screen}>
      {/* Sticky header */}
      <View
        style={[
          styles.headerWrap,
          { paddingTop: topSafe + spacing.sm, paddingHorizontal: horizontalPadding },
        ]}
      >
        <ResponsiveFrame style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={handleGoBack}
              style={styles.iconBtn}
              hitSlop={8}
              accessibilityLabel="Volver"
            >
              <Ionicons name="arrow-back" size={18} color={colors.text} />
            </Pressable>
            {!(session || offlineAuthorized) ? (
              <Pressable onPress={handleGoBack} style={{ marginLeft: spacing.sm }}>
                <BrandMark size="sm" />
              </Pressable>
            ) : null}
          </View>
          <View style={styles.headerRight}>
            <View style={styles.freeBadge}>
              <Text style={styles.freeBadgeText}>Lista interactiva</Text>
            </View>
            <Pressable onPress={handleShare} style={styles.iconBtn} hitSlop={8}>
              <Ionicons name="share-outline" size={18} color={colors.primary} />
            </Pressable>
          </View>
        </ResponsiveFrame>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: 150 + bottomSafe,
          },
        ]}
      >
        <ResponsiveFrame style={styles.frame}>
          {shareFeedback ? (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.toastText}>{shareFeedback}</Text>
            </View>
          ) : null}

          {savedNotice ? (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.toastText}>{savedNotice}</Text>
            </View>
          ) : null}

          {/* Editorial Title */}
          <View style={styles.hero}>
            <Text style={styles.authorEyebrow}>ENVIADA POR {recipe.authorName.toUpperCase()}</Text>
            <Text style={styles.title}>{recipe.title}</Text>
            {contextPills.length > 0 ? (
              <View style={styles.pillsRow}>
                {contextPills.map((label) => (
                  <View key={label} style={styles.contextPill}>
                    <Text style={styles.contextPillText}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* Interactive Tank Simulator */}
          <View style={[styles.simCard, shadows.card]}>
            <View style={styles.simTop}>
              <View style={styles.simLabelCol}>
                <Text style={styles.simTitle}>Ajusta los tanques</Text>
                <Text style={styles.simSub}>
                  {recipe.tankCapacityLiters} L por tanque · Recalcula todo al instante
                </Text>
              </View>
              <View style={styles.tankStepper}>
                <AnimatedPressable style={styles.stepCircle} onPress={() => stepTanks(-1)}>
                  <Ionicons name="remove" size={18} color={colors.text} />
                </AnimatedPressable>
                <TextInput
                  style={[styles.tankInput, tabularNums]}
                  keyboardType="decimal-pad"
                  value={tanksText}
                  onChangeText={setTanksText}
                />
                <AnimatedPressable style={styles.stepCircle} onPress={() => stepTanks(1)}>
                  <Ionicons name="add" size={18} color={colors.text} />
                </AnimatedPressable>
              </View>
            </View>

            {isModified ? (
              <FadeSlideIn offsetY={-4} duration={180}>
                <AnimatedPressable style={styles.resetBar} onPress={handleReset}>
                  <Ionicons name="refresh-outline" size={15} color={colors.accent} />
                  <Text style={styles.resetText}>
                    Restablecer original ({recipe.tanksCount}{' '}
                    {recipe.tanksCount === 1 ? 'tanque' : 'tanques'})
                  </Text>
                </AnimatedPressable>
              </FadeSlideIn>
            ) : null}
          </View>

          {/* Shopping List Items */}
          <View style={styles.listHeader}>
            <Text style={styles.sectionLabel}>LISTA DE INSUMOS</Text>
            <Text style={[styles.sectionCount, tabularNums]}>
              {totals.activeCount}/{recipe.items.length} seleccionados
            </Text>
          </View>

          <View style={styles.itemsList}>
            {rows.map(
              ({
                item,
                state,
                effVariantLabel,
                effVariantSize,
                totalQuantity,
                packagesUsed,
                subtotal,
                suggestion,
              }) => {
                const checked = state.checked;
                const breakdown = formatPackageBreakdown({
                  packagesUsed,
                  variantLabel: effVariantLabel,
                  variantSize: effVariantSize,
                  unitType: item.unitType,
                  dosePerTank: state.dosePerTank,
                  tanksCount: safeTanks,
                  totalQuantity,
                  isPerTank: true,
                });

                return (
                  <View
                    key={item.id}
                    style={[styles.itemCard, shadows.card, !checked && styles.itemCardMuted]}
                  >
                    <View style={styles.itemTop}>
                      <AnimatedPressable
                        onPress={() => toggleItem(item.id)}
                        style={[styles.checkbox, checked && styles.checkboxChecked]}
                        hitSlop={8}
                      >
                        {checked ? (
                          <Ionicons name="checkmark" size={15} color={colors.surface} />
                        ) : null}
                      </AnimatedPressable>

                      <View style={styles.itemInfo}>
                        <Text
                          style={[styles.itemName, !checked && styles.itemNameStrike]}
                          numberOfLines={2}
                        >
                          {item.productName}
                        </Text>
                        <Text style={styles.itemVariant}>Presentación: {effVariantLabel}</Text>
                      </View>

                      <Text style={[styles.itemCost, tabularNums, !checked && styles.itemNameStrike]}>
                        {formatMoney(subtotal)}
                      </Text>
                    </View>

                    {checked ? (
                      <View style={styles.itemCalcBlock}>
                        <View style={styles.needPill}>
                          <Ionicons name="cube-outline" size={13} color={colors.primary} />
                          <Text style={styles.needPillText}>
                            Necesitas: {breakdown.packagesHeadline}
                          </Text>
                        </View>
                        <View style={styles.itemBottom}>
                          <View style={styles.doseControl}>
                            <Pressable
                              style={styles.miniStep}
                              onPress={() => stepDose(item.id, item.unitType, -1)}
                            >
                              <Ionicons name="remove" size={14} color={colors.text} />
                            </Pressable>
                            <Text style={[styles.doseText, tabularNums]}>
                              {state.dosePerTank} {item.unitType}/tqe
                            </Text>
                            <Pressable
                              style={styles.miniStep}
                              onPress={() => stepDose(item.id, item.unitType, 1)}
                            >
                              <Ionicons name="add" size={14} color={colors.text} />
                            </Pressable>
                          </View>

                          <Text style={[styles.totalQtyText, tabularNums]}>
                            {breakdown.equationLine}
                          </Text>
                        </View>

                        {suggestion ? (
                          <View style={styles.bulkTipBox}>
                            <Text style={styles.bulkTipText}>
                              O{' '}
                              <Text style={styles.bulkTipStrong}>
                                {suggestion.altPackagesHeadline}
                              </Text>{' '}
                              (requiere medir
                              {suggestion.savings > 0.05
                                ? ` · ahorras ${formatMoney(suggestion.savings)}`
                                : ''}
                              )
                            </Text>
                            <Pressable
                              style={styles.bulkTipBtn}
                              onPress={() => applyVariantSuggestion(item.id, suggestion)}
                            >
                              <Text style={styles.bulkTipBtnText}>Cambiar</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              }
            )}
          </View>

          {/* Summary Card */}
          <View style={[styles.summaryCard, shadows.card]}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Estimado total ({safeTanks} tanques)</Text>
              <Text style={[styles.summaryTotal, tabularNums]}>
                {formatMoney(totals.grandTotal)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summarySubLabel}>Promedio por tanque</Text>
              <Text style={[styles.summarySubValue, tabularNums]}>
                {formatMoney(totals.perTank)}
              </Text>
            </View>
          </View>

          {recipe.notes ? (
            <View style={styles.notesCard}>
              <Text style={styles.notesTitle}>Indicaciones de {recipe.authorName}</Text>
              <Text style={styles.notesBody}>{recipe.notes}</Text>
            </View>
          ) : null}
        </ResponsiveFrame>
      </ScrollView>

      {/* Bottom Sticky CTA */}
      <View
        style={[
          styles.ctaWrap,
          { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.md },
        ]}
      >
        <ResponsiveFrame style={styles.ctaInner}>
          {!isApprovedUser ? (
            <View style={styles.guestPrompt}>
              <Text style={styles.guestText}>
                ¿Quieres guardar esta lista o llevar tus propias siembras?
              </Text>
              <AnimatedPressable
                style={[styles.ctaBtn, shadows.floating]}
                onPress={handleOpenSaveFlow}
              >
                <Ionicons name="bookmark-outline" size={18} color={colors.surface} />
                <Text style={styles.ctaBtnText}>Guardar en Brote</Text>
              </AnimatedPressable>
            </View>
          ) : (
            <AnimatedPressable
              style={[styles.ctaBtn, shadows.floating]}
              onPress={handleOpenSaveFlow}
              disabled={totals.activeCount === 0}
            >
              <Ionicons name="bookmark-outline" size={18} color={colors.surface} />
              <Text style={styles.ctaBtnText}>
                Guardar en una siembra · {formatMoney(totals.grandTotal)}
              </Text>
            </AnimatedPressable>
          )}
        </ResponsiveFrame>
      </View>

      {/* Save Into Crop Modal (Authenticated & Approved) */}
      <Modal
        visible={saveModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSaveModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setSaveModalOpen(false)} />
          <View style={[styles.modalSheet, { paddingBottom: modalBottomSafe + spacing.lg }]}>
            <View style={styles.grabHandle} />
            <ResponsiveFrame style={styles.modalInner}>
              <Text style={styles.modalTitle}>Guardar en tu campo</Text>
              <Text style={styles.modalSub}>
                Elige una siembra existente o crea una nueva con estos datos ({safeTanks} tanques).
              </Text>

              <Pressable style={styles.createNewCropBtn} onPress={createCropAndSave}>
                <Ionicons name="add-circle-outline" size={19} color={colors.primary} />
                <Text style={styles.createNewCropText}>
                  Crear siembra nueva “{recipe.title}”
                </Text>
              </Pressable>

              <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: spacing.xs }}>
                {crops.map((c) => (
                  <Pressable
                    key={c.id}
                    style={styles.cropPickRow}
                    onPress={() => saveIntoCrop(c.id)}
                  >
                    <View>
                      <Text style={styles.cropPickName}>{c.name}</Text>
                      <Text style={styles.cropPickMeta}>
                        {[c.cropType, c.location].filter(Boolean).join(' · ') || 'Siembra activa'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                  </Pressable>
                ))}
              </ScrollView>
            </ResponsiveFrame>
          </View>
        </View>
      </Modal>
    </ScreenFadeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  centerScreen: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingText: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted },
  errorTitle: { fontFamily: fonts.serif, fontSize: 28, color: colors.text, marginTop: spacing.sm },
  errorBody: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  backHomeBtn: {
    marginTop: spacing.md,
    minHeight: 46,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    justifyContent: 'center',
  },
  backHomeText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 14 },
  headerWrap: { paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freeBadge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  freeBadgeText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  scrollContent: { paddingTop: spacing.md },
  frame: { gap: spacing.md },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  toastText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  hero: { gap: spacing.xs },
  authorEyebrow: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.accent,
  },
  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, color: colors.text },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  contextPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  contextPillText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  simCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  simTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  simLabelCol: { flex: 1, minWidth: 0, gap: 2 },
  simTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  simSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  tankStepper: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  stepCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tankInput: {
    width: 52,
    minWidth: 52,
    maxWidth: 60,
    height: 38,
    fontSize: 18,
    color: colors.text,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  resetBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: radii.sm,
    backgroundColor: '#FBF1EC',
    borderWidth: 1,
    borderColor: '#EAD0C4',
  },
  resetText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.accent },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.textMuted,
  },
  sectionCount: { fontSize: 12, color: colors.textMuted },
  itemsList: { gap: spacing.sm },
  itemCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemCardMuted: { opacity: 0.6 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemInfo: { flex: 1, gap: 1 },
  itemName: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  itemNameStrike: { textDecorationLine: 'line-through', color: colors.textMuted },
  itemVariant: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  itemCost: { fontSize: 15, color: colors.text },
  itemCalcBlock: {
    gap: 8,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  needPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  needPillText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  itemBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  doseControl: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniStep: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doseText: { fontSize: 12, color: colors.text },
  totalQtyText: { fontSize: 11, color: colors.textSecondary, flexShrink: 1 },
  bulkTipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: '#FAF5E8',
    borderWidth: 1,
    borderColor: '#E8DCB8',
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  bulkTipText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  bulkTipStrong: { fontFamily: fonts.sansBold, color: colors.text },
  bulkTipBtn: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  bulkTipBtnText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  summaryCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  summaryTotal: { fontSize: 20, color: colors.text },
  summarySubLabel: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted },
  summarySubValue: { fontSize: 14, color: colors.primary },
  notesCard: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  notesTitle: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textSecondary },
  notesBody: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19, color: colors.text },
  ctaWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(243, 241, 235, 0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  ctaInner: { gap: spacing.xs },
  guestPrompt: { gap: 6 },
  guestText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ctaBtn: {
    minHeight: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  ctaBtnText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.surface },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(17, 21, 19, 0.45)',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  grabHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  modalInner: { gap: spacing.md },
  modalTitle: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  modalSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted },
  createNewCropBtn: {
    minHeight: 50,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  createNewCropText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.primary, flex: 1 },
  cropPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  cropPickName: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  cropPickMeta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
});
