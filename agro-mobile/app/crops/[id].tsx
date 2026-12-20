import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { CropStatsView } from '../../src/components/CropStatsView';
import { MiniMapCard } from '../../src/components/MiniMapCard';
import { FadeSlideIn, SlidingSegmentedControl } from '../../src/components/Motion';
import {
  getCropById,
  getProductCategoryMap,
  listCropApplications,
  listCropInvestments,
  softDeleteApplication,
  softDeleteCrop,
  softDeleteInvestment,
  updateCropLocation,
  type ApplicationWithInvestments,
  type CropRow,
  type InvestmentRow,
} from '../../src/db/repositories';
import {
  aggregateCropSummary,
  formatMoney,
  formatPackageBreakdown,
  getMajorUnitLabel,
} from '../../src/lib/cuadre';
import { captureCurrentLocation, getGpsAvailability, openInOpenStreetMap } from '../../src/lib/location';
import { createSharedCrop, createSharedRecipe, type SharedCropInvestmentItem } from '../../src/lib/api';
import { shareCropLink, shareRecipeLink } from '../../src/lib/shareRecipe';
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

type ViewTab = 'investments' | 'stats';
type TimelineFilter = 'all' | 'applications' | 'products' | 'other';
type SortMode = 'recent' | 'cost';

type TimelineEntry =
  | {
      kind: 'application';
      id: string;
      occurredAt: string;
      totalCost: number;
      app: ApplicationWithInvestments;
    }
  | {
      kind: 'investment';
      id: string;
      occurredAt: string;
      totalCost: number;
      inv: InvestmentRow;
    };

function confirmDestructive(title: string, message: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    if (typeof globalThis.confirm === 'function' && globalThis.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: onConfirm },
  ]);
}

function splitMoneyParts(amount: number | string): { whole: string; cents: string } {
  const n = Number(amount);
  const formatted = (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [whole, cents] = formatted.split('.');
  return { whole: `$${whole}`, cents: `.${cents ?? '00'}` };
}

export default function CropDetailScreen() {
  const { id, created, saved } = useLocalSearchParams<{
    id: string;
    created?: string;
    saved?: string;
  }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const refreshPendingCount = useAuthStore((s) => s.refreshPendingCount);
  const { horizontalPadding, bottomSafe, isCompact } = useResponsive();

  const [crop, setCrop] = useState<CropRow | null>(null);
  const [appsList, setAppsList] = useState<ApplicationWithInvestments[]>([]);
  const [investmentsList, setInvestmentsList] = useState<InvestmentRow[]>([]);
  const [categoryMap, setCategoryMap] = useState<Map<string, string>>(new Map());

  const [tab, setTab] = useState<ViewTab>('investments');
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [sharingCrop, setSharingCrop] = useState(false);

  useEffect(() => {
    if (created === '1') {
      setBannerText('Siembra lista. Registra tu primera fumigación o gasto abajo.');
    } else if (saved === '1') {
      setBannerText('Registro guardado. Tu inversión está actualizada.');
    }
  }, [created, saved]);

  const loadData = useCallback(() => {
    if (!user || !id) return;
    setCrop(getCropById(id, user.id));
    setAppsList(listCropApplications(id, user.id));
    setInvestmentsList(listCropInvestments(id, user.id));
    setCategoryMap(getProductCategoryMap());
    refreshPendingCount();
  }, [user, id, refreshPendingCount]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const tanksTotal = useMemo(
    () => appsList.reduce((acc, a) => acc + Number(a.tanksCount), 0),
    [appsList]
  );

  const summary = useMemo(
    () =>
      aggregateCropSummary(investmentsList, {
        tanksTotal,
        categoryByProductId: categoryMap,
      }),
    [investmentsList, tanksTotal, categoryMap]
  );

  const timeline = useMemo<TimelineEntry[]>(() => {
    const entries: TimelineEntry[] = [];

    if (filter === 'all' || filter === 'applications') {
      for (const app of appsList) {
        entries.push({
          kind: 'application',
          id: app.id,
          occurredAt: app.occurredAt,
          totalCost: Number(app.totalCost),
          app,
        });
      }
    }

    for (const inv of investmentsList) {
      if (inv.applicationId) continue;
      if (filter === 'applications') continue;
      if (filter === 'products' && inv.entryType !== 'product') continue;
      if (filter === 'other' && inv.entryType !== 'other_expense') continue;
      entries.push({
        kind: 'investment',
        id: inv.id,
        occurredAt: inv.occurredAt,
        totalCost: Number(inv.totalCost),
        inv,
      });
    }

    return entries.sort((a, b) =>
      sortMode === 'cost'
        ? b.totalCost - a.totalCost
        : b.occurredAt.localeCompare(a.occurredAt)
    );
  }, [appsList, investmentsList, filter, sortMode]);

  const handleDeleteApp = (app: ApplicationWithInvestments) => {
    if (!user) return;
    confirmDestructive(
      'Eliminar fumigación',
      `¿Eliminar "${app.title}" y todos sus productos asociados?`,
      () => {
        softDeleteApplication(user.id, app.id);
        loadData();
      }
    );
  };

  const handleShareApp = async (app: ApplicationWithInvestments) => {
    if (!crop || app.investments.length === 0) return;
    try {
      const res = await createSharedRecipe({
        title: app.title,
        location: crop.location,
        cropType: crop.cropType,
        areaValue: crop.areaValue ? Number(crop.areaValue) : null,
        areaUnit: crop.areaUnit === 'm2' ? 'm2' : crop.areaUnit === 'ha' ? 'ha' : null,
        tanksCount: Number(app.tanksCount) || 1,
        tankCapacityLiters: Number(app.tankCapacityLiters) || 200,
        notes: app.notes,
        items: app.investments.map((inv) => {
          const uType = inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : 'ml';
          const vSize = Number(inv.variantSize ?? 1) || 1;
          return {
            id: inv.id,
            productId: inv.productId,
            productVariantId: inv.productVariantId,
            productName: inv.productNameSnapshot ?? 'Producto',
            variantLabel: `${vSize.toLocaleString('es-EC')} ${uType}`,
            unitType: uType,
            variantSize: vSize,
            unitPrice: Number(inv.unitPrice ?? 0) || 0,
            dosePerTank:
              Number(inv.dosePerTank ?? 0) ||
              (Number(inv.totalQuantity ?? 1) / Math.max(Number(app.tanksCount) || 1, 1)),
          };
        }),
      });
      const outcome = await shareRecipeLink(res.recipe);
      if (outcome === 'cancelled') return;
      setBannerText(
        outcome === 'copied'
          ? `Enlace copiado para compartir (${res.recipe.code}).`
          : `Receta lista y compartida (${res.recipe.code}).`
      );
    } catch (err) {
      setBannerText(err instanceof Error ? err.message : 'No se pudo compartir la fumigación.');
    }
  };

  const handleDeleteInvestment = (item: InvestmentRow) => {
    if (!user) return;
    confirmDestructive(
      'Eliminar registro',
      `¿Eliminar "${item.productNameSnapshot ?? item.customLabel ?? 'este gasto'}"?`,
      () => {
        softDeleteInvestment(user.id, item.id);
        loadData();
      }
    );
  };

  const handleRequestGps = async () => {
    if (!user || !crop) return;
    const avail = getGpsAvailability();
    if (!avail.supported) {
      setGpsNotice(avail.reason ?? 'GPS no disponible en navegador sin HTTPS.');
      return;
    }
    setLocating(true);
    setGpsNotice(null);
    try {
      const captured = await captureCurrentLocation();
      updateCropLocation(user.id, crop.id, {
        latitude: captured.latitude,
        longitude: captured.longitude,
        location: captured.label,
      });
      loadData();
      setBannerText('Ubicación guardada en el mapa.');
    } catch (err) {
      setGpsNotice(err instanceof Error ? err.message : 'No se pudo obtener la ubicación.');
    } finally {
      setLocating(false);
    }
  };

  const handleShareCrop = async () => {
    if (!crop || sharingCrop) return;
    setSharingCrop(true);
    try {
      const mapItem = (inv: InvestmentRow): SharedCropInvestmentItem => ({
        id: inv.id,
        entryType: inv.entryType === 'other_expense' ? 'other_expense' : 'product',
        occurredAt: inv.occurredAt,
        productId: inv.productId,
        productVariantId: inv.productVariantId,
        productNameSnapshot: inv.productNameSnapshot,
        customLabel: inv.customLabel,
        unitType: inv.unitType === 'g' ? 'g' : inv.unitType === 'u' ? 'u' : inv.unitType === 'ml' ? 'ml' : null,
        variantSize: inv.variantSize != null ? Number(inv.variantSize) : null,
        unitPrice: inv.unitPrice != null ? Number(inv.unitPrice) : null,
        packagesUsed: inv.packagesUsed != null ? Number(inv.packagesUsed) : null,
        dosePerTank: inv.dosePerTank != null ? Number(inv.dosePerTank) : null,
        totalQuantity: inv.totalQuantity != null ? Number(inv.totalQuantity) : null,
        totalCost: Number(inv.totalCost) || 0,
        notes: inv.notes,
      });

      const standalone = investmentsList.filter((i) => !i.applicationId).map(mapItem);
      const apps = appsList.map((a) => ({
        id: a.id,
        title: a.title,
        tanksCount: Number(a.tanksCount) || 1,
        tankCapacityLiters: Number(a.tankCapacityLiters) || 200,
        occurredAt: a.occurredAt,
        notes: a.notes,
        totalCost: Number(a.totalCost) || 0,
        items: a.investments.map(mapItem),
      }));

      const res = await createSharedCrop({
        name: crop.name,
        projectType: crop.projectType,
        cropType: crop.cropType,
        location: crop.location,
        latitude: crop.latitude != null ? Number(crop.latitude) : null,
        longitude: crop.longitude != null ? Number(crop.longitude) : null,
        areaValue: crop.areaValue != null ? Number(crop.areaValue) : null,
        areaUnit: crop.areaUnit === 'm2' ? 'm2' : crop.areaUnit === 'ha' ? 'ha' : null,
        startedAt: crop.startedAt,
        snapshot: {
          summary: {
            totalInvested: summary.totalInvested,
            productsTotal: summary.productsTotal,
            otherExpensesTotal: summary.otherExpensesTotal,
            tanksTotal: Number(summary.tanksTotal) || 0,
            applicationsCount: apps.length,
            standaloneCount: standalone.length,
          },
          applications: apps,
          standaloneInvestments: standalone,
        },
      });
      const outcome = await shareCropLink(res.sharedCrop);
      if (outcome === 'cancelled') return;
      setBannerText(
        outcome === 'copied'
          ? `Enlace copiado para compartir (${res.sharedCrop.code}).`
          : `Historial de siembra compartido (${res.sharedCrop.code}).`
      );
    } catch (err) {
      setBannerText(err instanceof Error ? err.message : 'No se pudo compartir esta siembra.');
    } finally {
      setSharingCrop(false);
    }
  };

  const handleDeleteCrop = () => {
    if (!user || !crop) return;
    confirmDestructive('Eliminar registro', `¿Eliminar "${crop.name}" de tu lista?`, () => {
      softDeleteCrop(user.id, crop.id);
      refreshPendingCount();
      router.back();
    });
  };

  if (!crop) {
    return (
      <View style={styles.missing}>
        <Text style={styles.missingText}>Siembra no encontrada.</Text>
      </View>
    );
  }

  const meta = getProjectMeta(crop.projectType);
  const moneyParts = splitMoneyParts(summary.totalInvested);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable
              onPress={() => void handleShareCrop()}
              disabled={sharingCrop}
              hitSlop={8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: radii.pill,
                backgroundColor: colors.accentSoft,
                borderWidth: 1,
                borderColor: colors.accentBorder,
                marginRight: 4,
              }}
            >
              <Ionicons name="share-outline" size={15} color={colors.primary} />
              <Text style={{ fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary }}>
                {sharingCrop ? 'Generando…' : 'Compartir'}
              </Text>
            </Pressable>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: horizontalPadding, paddingBottom: 118 + bottomSafe },
        ]}
      >
        <ResponsiveFrame style={styles.frame}>
          {bannerText ? (
            <View style={styles.banner}>
              <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
              <Text style={styles.bannerText}>{bannerText}</Text>
              <Pressable onPress={() => setBannerText(null)} hitSlop={8}>
                <Ionicons name="close" size={18} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}

          {/* Balanced 2-Column Editorial Hero + Embedded Mini-Map */}
          <View style={styles.heroBlock}>
            <View style={styles.heroMainRow}>
              <View style={styles.heroLeftCol}>
                <View style={[styles.typePill, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon} size={13} color={meta.color} />
                  <Text style={[styles.typePillText, { color: meta.color }]} numberOfLines={1}>
                    {meta.label}
                    {crop.cropType ? ` · ${crop.cropType}` : ''}
                  </Text>
                </View>

                <Text style={styles.cropTitle} numberOfLines={2}>
                  {crop.name}
                </Text>

                {crop.location ? (
                  <View style={styles.locRow}>
                    <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                    <Text style={styles.heroLocation} numberOfLines={1}>
                      {crop.location}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.amountRow}>
                  <Text
                    style={[styles.heroWhole, isCompact && styles.heroWholeCompact, tabularNums]}
                  >
                    {moneyParts.whole}
                  </Text>
                  <Text style={[styles.heroCents, tabularNums]}>{moneyParts.cents}</Text>
                </View>
              </View>

              <MiniMapCard
                latitude={crop.latitude}
                longitude={crop.longitude}
                width={isCompact ? 114 : 132}
                height={118}
                locating={locating}
                onPressMap={() => {
                  if (crop.latitude && crop.longitude) {
                    void openInOpenStreetMap(crop.latitude, crop.longitude);
                  }
                }}
                onRequestGps={handleRequestGps}
              />
            </View>

            {gpsNotice ? (
              <View style={styles.gpsNotice}>
                <Ionicons name="information-circle-outline" size={16} color={colors.info} />
                <Text style={styles.gpsNoticeText}>{gpsNotice}</Text>
                <Pressable onPress={() => setGpsNotice(null)} hitSlop={8}>
                  <Ionicons name="close" size={16} color={colors.info} />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.kpiRow}>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Insumos</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {formatMoney(summary.productsTotal)}
                </Text>
              </View>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Otros</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {formatMoney(summary.otherExpensesTotal)}
                </Text>
              </View>
              <View style={[styles.kpiBox, shadows.card]}>
                <Text style={styles.kpiLabel}>Tanques</Text>
                <Text style={[styles.kpiValue, tabularNums]}>
                  {Number(summary.tanksTotal).toLocaleString('es-EC', { maximumFractionDigits: 1 })}
                </Text>
              </View>
            </View>
          </View>

          {/* Segmented Tabs */}
          <SlidingSegmentedControl<ViewTab>
            options={[
              { key: 'investments', label: 'Inversiones' },
              { key: 'stats', label: 'Estadísticas' },
            ]}
            value={tab}
            onChange={setTab}
          />

          <FadeSlideIn triggerKey={tab} offsetY={8} duration={210}>
          {tab === 'stats' ? (
            <CropStatsView summary={summary} />
          ) : (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>Movimientos</Text>
                <Pressable
                  style={styles.sortBtn}
                  onPress={() => setSortMode(sortMode === 'recent' ? 'cost' : 'recent')}
                >
                  <Ionicons name="swap-vertical" size={13} color={colors.text} />
                  <Text style={styles.sortBtnText}>
                    {sortMode === 'recent' ? 'Recientes' : 'Mayor $'}
                  </Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterScroll}
              >
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'applications', label: 'Fumigaciones' },
                    { key: 'products', label: 'Productos' },
                    { key: 'other', label: 'Otros' },
                  ] as const
                ).map((f) => (
                  <Pressable
                    key={f.key}
                    style={[styles.filterChip, filter === f.key && styles.filterChipActive]}
                    onPress={() => setFilter(f.key)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        filter === f.key && styles.filterChipTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              {timeline.length === 0 ? (
                <View style={[styles.emptyCard, shadows.card]}>
                  <Text style={styles.emptyTitle}>Sin registros aún.</Text>
                  <Text style={styles.emptyText}>
                    Toca “Registrar inversión” abajo para añadir una fumigación por tanques, un producto o un gasto.
                  </Text>
                </View>
              ) : (
                timeline.map((entry) => {
                  if (entry.kind === 'application') {
                    const app = entry.app;
                    const isOpen = expandedAppId === app.id;
                    const tanksNum = Number(app.tanksCount);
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
                              {tanksNum === 1 ? 'tanque' : 'tanques'} ·{' '}
                              {Number(app.tankCapacityLiters)} L
                            </Text>
                            <Text style={styles.appTitle}>{app.title}</Text>
                            <Text style={styles.appMeta} numberOfLines={1}>
                              {app.investments.length}{' '}
                              {app.investments.length === 1 ? 'producto' : 'productos'} ·{' '}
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
                            {app.investments.map((inv) => {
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
                                      {inv.productNameSnapshot}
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
                            <View style={styles.invFooter}>
                              <Text style={styles.invDate}>
                                {new Date(app.occurredAt).toLocaleString('es-EC', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </Text>
                              <View style={styles.invFooterActions}>
                                <Pressable
                                  style={styles.shareAppBtn}
                                  onPress={() => void handleShareApp(app)}
                                  hitSlop={8}
                                >
                                  <Ionicons name="share-outline" size={14} color={colors.primary} />
                                  <Text style={styles.shareAppLink}>Compartir</Text>
                                </Pressable>
                                <Pressable onPress={() => handleDeleteApp(app)} hitSlop={8}>
                                  <Text style={styles.deleteLink}>Eliminar aplicación</Text>
                                </Pressable>
                              </View>
                            </View>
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
                  const unitCost = inv.costPerUnit ? Number(inv.costPerUnit) : 0;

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
                                {uType !== 'u'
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

                      <View style={styles.invFooter}>
                        <Text style={styles.invDate}>
                          {new Date(inv.occurredAt).toLocaleString('es-EC', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                        <Pressable onPress={() => handleDeleteInvestment(inv)} hitSlop={8}>
                          <Text style={styles.deleteLink}>Eliminar</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}
          </FadeSlideIn>

          <Pressable style={styles.deleteCropBtn} onPress={handleDeleteCrop}>
            <Ionicons name="trash-outline" size={16} color={colors.danger} />
            <Text style={styles.deleteCropText}>Eliminar siembra / proyecto</Text>
          </Pressable>
        </ResponsiveFrame>
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.xs },
        ]}
      >
        <ResponsiveFrame>
          <Pressable
            style={[styles.addBtn, shadows.floating]}
            onPress={() => router.push(`/crops/${crop.id}/add-investment`)}
          >
            <Ionicons name="add" size={20} color={colors.surface} />
            <Text style={styles.addBtnText}>Registrar inversión</Text>
          </Pressable>
        </ResponsiveFrame>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  missingText: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 15 },
  scrollContent: { paddingTop: spacing.xs },
  frame: { gap: spacing.lg },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  bannerText: { fontFamily: fonts.sansBold, flex: 1, fontSize: 13, color: colors.primary },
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
  heroLeftCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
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
  cropTitle: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 35, color: colors.text },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroLocation: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 12, flex: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  heroWhole: { fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1.1 },
  heroWholeCompact: { fontSize: 28, lineHeight: 34 },
  heroCents: { fontSize: 18, color: colors.textMuted, marginLeft: 1 },
  gpsNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.infoBg,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  gpsNoticeText: {
    fontFamily: fonts.sansMedium,
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.info,
  },
  kpiRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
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
  tabsSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  tabBtnActive: { backgroundColor: colors.card },
  tabBtnText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textMuted },
  tabBtnTextActive: { fontFamily: fonts.sansBold, color: colors.text },
  section: { gap: spacing.sm },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  sectionHeading: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  filterScroll: { gap: 8, paddingBottom: 2 },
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
  sortBtn: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
  },
  sortBtnText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.text },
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
  appHeaderInfo: { flex: 1, gap: 2 },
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
  appItemInfo: { flex: 1, gap: 2 },
  appItemName: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  appItemDetail: { fontSize: 11, color: colors.textMuted },
  appItemCost: { fontSize: 13, color: colors.text },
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
  invInfoCol: { flex: 1, gap: 2 },
  invTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  invCost: { fontSize: 15, color: colors.text },
  invDetail: { fontSize: 11, color: colors.textMuted },
  invNotes: { fontFamily: fonts.serifItalic, fontSize: 14, color: colors.textMuted },
  invFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  invDate: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  deleteLink: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.danger },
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
  invFooterActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  shareAppBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shareAppLink: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.primary },
  deleteCropBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.md,
    marginTop: spacing.xs,
  },
  deleteCropText: { fontFamily: fonts.sansBold, color: colors.danger, fontSize: 13 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  addBtn: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 15 },
});
