import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandMark } from '../../src/components/BrandMark';
import { MiniMapCard } from '../../src/components/MiniMapCard';
import { AnimatedPressable, FadeSlideIn, ScreenFadeView } from '../../src/components/Motion';
import {
  createCrop,
  createOtherExpense,
  createProductInvestment,
  createTankApplication,
} from '../../src/db/repositories';
import {
  fetchPublicSharedCrop,
  type SharedCrop,
  type SharedCropApplication,
  type SharedCropInvestmentItem,
} from '../../src/lib/api';
import {
  formatMoney,
  formatPackageBreakdown,
  getMajorUnitLabel,
} from '../../src/lib/cuadre';
import { openInOpenStreetMap } from '../../src/lib/location';
import { shareCropLink } from '../../src/lib/shareRecipe';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import {
  colors,
  fonts,
  getProjectMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
} from '../../src/theme/tokens';

type HistoryEntry =
  | {
      kind: 'application';
      id: string;
      occurredAt: string;
      app: SharedCropApplication;
    }
  | {
      kind: 'investment';
      id: string;
      occurredAt: string;
      inv: SharedCropInvestmentItem;
    };

function splitMoneyParts(amount: number | string): { whole: string; cents: string } {
  const n = Number(amount);
  const formatted = (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [whole, cents] = formatted.split('.');
  return { whole: `$${whole}`, cents: `.${cents ?? '00'}` };
}

export default function PublicSharedCropScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { horizontalPadding, topSafe, bottomSafe, isCompact } = useResponsive();
  const {
    session,
    offlineAuthorized,
    user,
    profile,
    setPendingReturnPath,
    refreshPendingCount,
  } = useAuthStore();

  const [sharedCrop, setSharedCrop] = useState<SharedCrop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [savingCopy, setSavingCopy] = useState(false);

  const isApprovedUser = Boolean(
    session && user && (!profile || profile.approvalStatus === 'approved')
  );

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(session || offlineAuthorized ? '/(tabs)/crops' : '/(auth)/login');
  };

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetchPublicSharedCrop(code)
      .then((res) => {
        if (!active) return;
        setSharedCrop(res.sharedCrop);
        const firstApp = res.sharedCrop.snapshot.applications?.[0];
        if (firstApp) setExpandedAppId(firstApp.id);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar este cultivo compartido.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  const timeline = useMemo<HistoryEntry[]>(() => {
    if (!sharedCrop) return [];
    const entries: HistoryEntry[] = [];
    for (const app of sharedCrop.snapshot.applications ?? []) {
      entries.push({
        kind: 'application',
        id: app.id,
        occurredAt: app.occurredAt,
        app,
      });
    }
    for (const inv of sharedCrop.snapshot.standaloneInvestments ?? []) {
      entries.push({
        kind: 'investment',
        id: inv.id,
        occurredAt: inv.occurredAt,
        inv,
      });
    }
    return entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [sharedCrop]);

  const handleShare = async () => {
    if (!sharedCrop) return;
    try {
      const outcome = await shareCropLink(sharedCrop);
      if (outcome === 'cancelled') return;
      setShareFeedback(
        outcome === 'copied' ? 'Enlace copiado.' : 'Historial compartido.'
      );
      setTimeout(() => setShareFeedback(null), 2600);
    } catch {
      setShareFeedback('No se pudo compartir.');
    }
  };

  const handleSaveCopy = () => {
    if (!sharedCrop) return;
    if (!isApprovedUser || !user) {
      setPendingReturnPath(`/c/${sharedCrop.code}`);
      router.push({
        pathname: '/welcome-save',
        params: {
          type: 'crop',
          code: sharedCrop.code,
          title: sharedCrop.name,
        },
      });
      return;
    }

    if (savingCopy) return;
    setSavingCopy(true);
    try {
      const allowedTypes = ['siembra', 'lote', 'invernadero', 'proyecto', 'otro'] as const;
      const safeType = allowedTypes.includes(
        sharedCrop.projectType as (typeof allowedTypes)[number]
      )
        ? (sharedCrop.projectType as (typeof allowedTypes)[number])
        : 'siembra';

      const created = createCrop(user.id, {
        name: sharedCrop.name,
        projectType: safeType,
        location: sharedCrop.location,
        latitude: sharedCrop.latitude != null ? String(sharedCrop.latitude) : null,
        longitude: sharedCrop.longitude != null ? String(sharedCrop.longitude) : null,
        cropType: sharedCrop.cropType,
        areaValue: sharedCrop.areaValue != null ? String(sharedCrop.areaValue) : null,
        areaUnit: sharedCrop.areaUnit ?? 'ha',
      });

      for (const app of sharedCrop.snapshot.applications ?? []) {
        const validItems = (app.items ?? []).filter(
          (i) => i.entryType === 'product' && Number(i.variantSize ?? 0) > 0
        );
        if (validItems.length === 0) continue;
        createTankApplication(user.id, created.id, {
          title: app.title,
          tanksCount: String(Math.max(Number(app.tanksCount) || 1, 0.1)),
          tankCapacityLiters: String(Math.max(Number(app.tankCapacityLiters) || 200, 1)),
          notes: app.notes
            ? `${app.notes}\n(Copia de ${sharedCrop.authorName})`
            : `Copia de ${sharedCrop.authorName}`,
          items: validItems.map((inv) => {
            const uType = inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : 'ml';
            const tanksNum = Math.max(Number(app.tanksCount) || 1, 0.1);
            const dose =
              Number(inv.dosePerTank ?? 0) ||
              Number(inv.totalQuantity ?? 1) / tanksNum;
            return {
              productId: inv.productId,
              productVariantId: inv.productVariantId,
              productNameSnapshot: inv.productNameSnapshot ?? 'Producto',
              unitType: uType,
              variantSize: String(inv.variantSize ?? 1),
              unitPrice: String(Math.max(Number(inv.unitPrice ?? 0) || 0, 0)),
              inputMode: 'per_tank',
              value: String(Math.max(dose, 0.01)),
              notes: inv.notes,
            };
          }),
        });
      }

      for (const inv of sharedCrop.snapshot.standaloneInvestments ?? []) {
        if (inv.entryType === 'other_expense') {
          createOtherExpense(user.id, created.id, {
            customLabel: inv.customLabel ?? 'Otro gasto',
            totalCost: String(Math.max(Number(inv.totalCost) || 0, 0)),
            notes: inv.notes,
          });
        } else if (Number(inv.variantSize ?? 0) > 0) {
          const uType = inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : 'ml';
          const usePackages = Number(inv.packagesUsed ?? 0) > 0;
          createProductInvestment(user.id, created.id, {
            productId: inv.productId,
            productVariantId: inv.productVariantId,
            productNameSnapshot: inv.productNameSnapshot ?? 'Producto',
            unitType: uType,
            variantSize: String(inv.variantSize ?? 1),
            unitPrice: String(Math.max(Number(inv.unitPrice ?? 0) || 0, 0)),
            mode: usePackages ? 'packages' : 'dosage',
            quantityInput: String(
              usePackages
                ? Number(inv.packagesUsed ?? 1)
                : Math.max(Number(inv.totalQuantity ?? 1), 0.01)
            ),
            notes: inv.notes,
          });
        }
      }

      refreshPendingCount();
      setShareFeedback('Copia guardada en tus siembras.');
      setTimeout(() => {
        router.replace(`/crops/${created.id}`);
      }, 450);
    } catch (err) {
      setShareFeedback(
        err instanceof Error ? err.message : 'No se pudo guardar la copia.'
      );
      setSavingCopy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerScreen}>
        <BrandMark size="md" />
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.md }} />
        <Text style={styles.loadingText}>Cargando historial de cultivo…</Text>
      </View>
    );
  }

  if (error || !sharedCrop) {
    return (
      <View style={[styles.centerScreen, { paddingHorizontal: horizontalPadding }]}>
        <BrandMark size="md" />
        <Text style={styles.errorTitle}>Enlace no disponible</Text>
        <Text style={styles.errorBody}>
          {error ?? 'Este cultivo compartido no existe o fue eliminado.'}
        </Text>
        <Pressable
          style={styles.backHomeBtn}
          onPress={() => router.replace(session ? '/(tabs)/crops' : '/(auth)/login')}
        >
          <Text style={styles.backHomeText}>
            {session ? 'Ir a mis siembras' : 'Entrar a Brote'}
          </Text>
        </Pressable>
      </View>
    );
  }

  const meta = getProjectMeta(sharedCrop.projectType);
  const summary = sharedCrop.snapshot.summary;
  const moneyParts = splitMoneyParts(summary?.totalInvested ?? 0);
  const contextPills = [
    sharedCrop.cropType,
    sharedCrop.areaValue ? `${sharedCrop.areaValue} ${sharedCrop.areaUnit ?? 'ha'}` : null,
    sharedCrop.location,
  ].filter((x): x is string => Boolean(x));

  const hasCoords = sharedCrop.latitude != null && sharedCrop.longitude != null;

  return (
    <ScreenFadeView style={styles.screen}>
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
              <Text style={styles.freeBadgeText}>Cultivo compartido</Text>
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

          <View style={styles.heroBlock}>
            <View style={styles.heroMainRow}>
              <View style={styles.heroLeftCol}>
                <Text style={styles.authorEyebrow}>
                  COMPARTIDO POR {sharedCrop.authorName.toUpperCase()}
                </Text>

                <View style={[styles.typePill, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon} size={13} color={meta.color} />
                  <Text style={[styles.typePillText, { color: meta.color }]} numberOfLines={1}>
                    {meta.label}
                  </Text>
                </View>

                <Text style={styles.title}>{sharedCrop.name}</Text>

                <View style={styles.amountRow}>
                  <Text
                    style={[styles.heroWhole, isCompact && styles.heroWholeCompact, tabularNums]}
                  >
                    {moneyParts.whole}
                  </Text>
                  <Text style={[styles.heroCents, tabularNums]}>{moneyParts.cents}</Text>
                </View>
              </View>

              {hasCoords ? (
                <MiniMapCard
                  latitude={String(sharedCrop.latitude)}
                  longitude={String(sharedCrop.longitude)}
                  width={isCompact ? 114 : 132}
                  height={118}
                  onPressMap={() => {
                    if (sharedCrop.latitude != null && sharedCrop.longitude != null) {
                      void openInOpenStreetMap(
                        String(sharedCrop.latitude),
                        String(sharedCrop.longitude)
                      );
                    }
                  }}
                />
              ) : null}
            </View>

            {contextPills.length > 0 ? (
              <View style={styles.pillsRow}>
                {contextPills.map((label) => (
                  <View key={label} style={styles.contextPill}>
                    <Text style={styles.contextPillText}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.kpiRow}>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Insumos</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {formatMoney(summary?.productsTotal ?? 0)}
                </Text>
              </View>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Otros</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {formatMoney(summary?.otherExpensesTotal ?? 0)}
                </Text>
              </View>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Tanques</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {Number(summary?.tanksTotal ?? 0).toLocaleString('es-EC', {
                    maximumFractionDigits: 1,
                  })}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.listHeader}>
            <Text style={styles.sectionLabel}>HISTORIAL DE APLICACIONES</Text>
            <Text style={[styles.sectionCount, tabularNums]}>
              {timeline.length} {timeline.length === 1 ? 'registro' : 'registros'}
            </Text>
          </View>

          {timeline.length === 0 ? (
            <View style={[styles.emptyCard, shadows.card]}>
              <Text style={styles.emptyTitle}>Sin movimientos aún.</Text>
              <Text style={styles.emptyText}>
                Esta siembra todavía no tenía aplicaciones ni gastos registrados al compartirse.
              </Text>
            </View>
          ) : (
            <View style={styles.itemsList}>
              {timeline.map((entry) => {
                if (entry.kind === 'application') {
                  const app = entry.app;
                  const isOpen = expandedAppId === app.id;
                  const tanksNum = Number(app.tanksCount) || 1;
                  const costPerTank = tanksNum > 0 ? Number(app.totalCost) / tanksNum : 0;

                  return (
                    <View key={`app-${app.id}`} style={[styles.appCard, shadows.card]}>
                      <Pressable
                        style={styles.appHeader}
                        onPress={() => setExpandedAppId(isOpen ? null : app.id)}
                      >
                        <View style={styles.appIconTile}>
                          <Ionicons name="water-outline" size={19} color={colors.primary} />
                        </View>
                        <View style={styles.appHeaderInfo}>
                          <Text style={styles.appBadge}>
                            {tanksNum.toLocaleString('es-EC')}{' '}
                            {tanksNum === 1 ? 'tanque' : 'tanques'} · {app.tankCapacityLiters} L
                          </Text>
                          <Text style={styles.appTitle}>{app.title}</Text>
                          <Text style={styles.appMeta} numberOfLines={1}>
                            {app.items.length}{' '}
                            {app.items.length === 1 ? 'producto' : 'productos'} ·{' '}
                            <Text style={styles.appMetaMono}>
                              ${costPerTank.toFixed(2)}/tqe
                            </Text>
                          </Text>
                        </View>
                        <View style={styles.appRight}>
                          <Text style={[styles.appTotal, tabularNums]}>
                            {formatMoney(app.totalCost)}
                          </Text>
                          <Ionicons
                            name={isOpen ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={colors.textMuted}
                          />
                        </View>
                      </Pressable>

                      {isOpen ? (
                        <FadeSlideIn offsetY={6} duration={180}>
                          <View style={styles.appBody}>
                            {app.items.map((inv) => {
                              const uType =
                                inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : 'ml';
                              const breakdown = formatPackageBreakdown({
                                packagesUsed: inv.packagesUsed ?? 0,
                                variantSize: inv.variantSize ?? 0,
                                unitType: uType,
                                dosePerTank: inv.dosePerTank ?? 0,
                                tanksCount: app.tanksCount,
                                totalQuantity: inv.totalQuantity ?? 0,
                                isPerTank: true,
                              });
                              return (
                                <View key={inv.id} style={styles.appItemRow}>
                                  <View style={styles.appItemInfo}>
                                    <Text style={styles.appItemName}>
                                      {inv.productNameSnapshot ?? 'Producto'}
                                    </Text>
                                    <View style={styles.appPkgPill}>
                                      <Text style={styles.appPkgPillText}>
                                        {breakdown.packagesHeadline}
                                      </Text>
                                    </View>
                                    <Text style={[styles.appItemDetail, tabularNums]}>
                                      {breakdown.equationLine}
                                    </Text>
                                  </View>
                                  <Text style={[styles.appItemCost, tabularNums]}>
                                    {formatMoney(inv.totalCost)}
                                  </Text>
                                </View>
                              );
                            })}
                            {app.notes ? <Text style={styles.invNotes}>{app.notes}</Text> : null}
                            <Text style={styles.invDate}>
                              {new Date(app.occurredAt).toLocaleString('es-EC', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </Text>
                          </View>
                        </FadeSlideIn>
                      ) : null}
                    </View>
                  );
                }

                const inv = entry.inv;
                const isProduct = inv.entryType === 'product';
                const uType = inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : 'ml';
                const major = getMajorUnitLabel(uType);
                const qty = Number(inv.totalQuantity ?? 0);
                const unitCost = qty > 0 ? Number(inv.totalCost) / qty : 0;

                return (
                  <View key={`inv-${inv.id}`} style={[styles.invCard, shadows.card]}>
                    <View style={styles.invHeader}>
                      <View
                        style={[
                          styles.invIconTile,
                          { backgroundColor: isProduct ? colors.mlBg : colors.surfaceMuted },
                        ]}
                      >
                        <Ionicons
                          name={isProduct ? 'cube-outline' : 'wallet-outline'}
                          size={18}
                          color={isProduct ? colors.mlText : colors.textSecondary}
                        />
                      </View>
                      <View style={styles.invInfoCol}>
                        <Text style={styles.invTitle} numberOfLines={1}>
                          {isProduct
                            ? inv.productNameSnapshot ?? 'Producto'
                            : inv.customLabel ?? 'Otro gasto'}
                        </Text>
                        {isProduct ? (
                          <View style={{ gap: 3 }}>
                            <View style={styles.appPkgPill}>
                              <Text style={styles.appPkgPillText}>
                                {
                                  formatPackageBreakdown({
                                    packagesUsed: inv.packagesUsed ?? 0,
                                    variantSize: inv.variantSize ?? 0,
                                    unitType: uType,
                                    totalQuantity: inv.totalQuantity ?? 0,
                                    isPerTank: false,
                                  }).packagesHeadline
                                }
                              </Text>
                            </View>
                            <Text style={[styles.invDetail, tabularNums]}>
                              Compra individual
                              {uType !== 'u' && unitCost > 0
                                ? ` · $${(unitCost * 1000).toFixed(2)}/${major}`
                                : ''}
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.invDetail}>Gasto operativo</Text>
                        )}
                      </View>
                      <Text style={[styles.invCost, tabularNums]}>
                        {formatMoney(inv.totalCost)}
                      </Text>
                    </View>
                    {inv.notes ? <Text style={styles.invNotes}>{inv.notes}</Text> : null}
                    <Text style={styles.invDate}>
                      {new Date(inv.occurredAt).toLocaleString('es-EC', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </ResponsiveFrame>
      </ScrollView>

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
                ¿Quieres guardar esta siembra y llevar tu propio registro?
              </Text>
              <AnimatedPressable
                style={[styles.ctaBtn, shadows.floating]}
                onPress={handleSaveCopy}
              >
                <Ionicons name="bookmark-outline" size={18} color={colors.surface} />
                <Text style={styles.ctaBtnText}>Guardar en Brote</Text>
              </AnimatedPressable>
            </View>
          ) : (
            <AnimatedPressable
              style={[styles.ctaBtn, shadows.floating]}
              onPress={handleSaveCopy}
              disabled={savingCopy}
            >
              {savingCopy ? (
                <ActivityIndicator color={colors.surface} size="small" />
              ) : (
                <Ionicons name="copy-outline" size={18} color={colors.surface} />
              )}
              <Text style={styles.ctaBtnText}>
                {savingCopy ? 'Guardando copia…' : 'Guardar copia en mis siembras'}
              </Text>
            </AnimatedPressable>
          )}
        </ResponsiveFrame>
      </View>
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
  headerWrap: {
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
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
  heroBlock: {
    gap: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroLeftCol: { flex: 1, minWidth: 0, gap: 5 },
  authorEyebrow: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: colors.accent,
  },
  typePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  typePillText: { fontFamily: fonts.sansBold, fontSize: 11 },
  title: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 36, color: colors.text },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  heroWhole: { fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1.1 },
  heroWholeCompact: { fontSize: 28, lineHeight: 34 },
  heroCents: { fontSize: 18, color: colors.textMuted, marginLeft: 1 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  contextPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  contextPillText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  kpiRow: { flexDirection: 'row', gap: spacing.sm },
  kpiBox: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 2,
  },
  kpiLabel: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 11 },
  kpiValue: { color: colors.text, fontSize: 14 },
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
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 24, color: colors.text },
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  appCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    overflow: 'hidden',
  },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.md,
  },
  appIconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appHeaderInfo: { flex: 1, minWidth: 0, gap: 2 },
  appBadge: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  appTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  appMeta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  appMetaMono: { fontFamily: fonts.monoBold, fontSize: 11, color: colors.primary },
  appRight: { alignItems: 'flex-end', gap: 4 },
  appTotal: { fontSize: 16, color: colors.text },
  appBody: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  appItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  appItemInfo: { flex: 1, minWidth: 0, gap: 2 },
  appItemName: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  appItemDetail: { fontSize: 11, color: colors.textMuted },
  appItemCost: { fontSize: 13, color: colors.text },
  appPkgPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 2,
  },
  appPkgPillText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.primary },
  invCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  invHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  invIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invInfoCol: { flex: 1, minWidth: 0, gap: 2 },
  invTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  invCost: { fontSize: 15, color: colors.text },
  invDetail: { fontSize: 11, color: colors.textMuted },
  invNotes: { fontFamily: fonts.serifItalic, fontSize: 14, color: colors.textMuted },
  invDate: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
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
});
