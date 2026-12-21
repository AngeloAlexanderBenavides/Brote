import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { BrandMark } from '../../src/components/BrandMark';
import { InstallAppBanner } from '../../src/components/InstallAppBanner';
import { AnimatedPressable, ScreenFadeView } from '../../src/components/Motion';
import { listCropsWithTotals, type CropWithTotals } from '../../src/db/repositories';
import { formatMoney } from '../../src/lib/cuadre';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import {
  PROJECT_TYPE_META,
  colors,
  fonts,
  getProjectMeta,
  radii,
  shadows,
  spacing,
  tabularNums,
  type ProjectTypeKey,
} from '../../src/theme/tokens';

const FILTER_TYPES: ('all' | ProjectTypeKey)[] = [
  'all',
  'siembra',
  'lote',
  'invernadero',
  'proyecto',
  'otro',
];

function splitMoneyParts(amount: number): { whole: string; cents: string } {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [whole, cents] = formatted.split('.');
  return { whole: `$${whole}`, cents: `.${cents ?? '00'}` };
}

export default function CropsScreen() {
  const router = useRouter();
  const { user, profile, isOnline, isSyncing, pendingSyncCount, syncNow, refreshPendingCount } =
    useAuthStore();
  const { horizontalPadding, topSafe, bottomSafe, isCompact } = useResponsive();

  const [cropsList, setCropsList] = useState<CropWithTotals[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | ProjectTypeKey>('all');

  const loadCrops = useCallback(() => {
    if (!user) return;
    setCropsList(listCropsWithTotals(user.id));
    refreshPendingCount();
  }, [user, refreshPendingCount]);

  useFocusEffect(
    useCallback(() => {
      loadCrops();
    }, [loadCrops])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await syncNow();
    loadCrops();
    setRefreshing(false);
  };

  const filteredCrops = useMemo(() => {
    if (typeFilter === 'all') return cropsList;
    return cropsList.filter((c) => (c.projectType || 'siembra') === typeFilter);
  }, [cropsList, typeFilter]);

  const totalPortfolio = useMemo(
    () => cropsList.reduce((acc, c) => acc + Number(c.totalInvested), 0),
    [cropsList]
  );
  const totalTanks = useMemo(
    () => cropsList.reduce((acc, c) => acc + Number(c.tanksTotal ?? 0), 0),
    [cropsList]
  );

  const moneyParts = splitMoneyParts(totalPortfolio);

  const syncTone = !isOnline || pendingSyncCount > 0 ? 'warn' : 'ok';
  const syncLabel = isSyncing
    ? 'Sincronizando'
    : !isOnline
      ? 'Offline'
      : pendingSyncCount > 0
        ? `${pendingSyncCount} pend.`
        : 'Al día';

  return (
    <ScreenFadeView style={styles.screen}>
      {/* Airy editorial header */}
      <View
        style={[
          styles.headerWrap,
          { paddingTop: topSafe + spacing.md, paddingHorizontal: horizontalPadding },
        ]}
      >
        <ResponsiveFrame style={styles.headerRow}>
          <BrandMark size="sm" wordmarkStyle="caps" />
          <View style={styles.headerActions}>
            <Pressable
              style={styles.sharePill}
              onPress={() => router.push('/recipes/create')}
              hitSlop={6}
              accessibilityLabel="Crear receta compartible"
            >
              <Ionicons name="share-social-outline" size={14} color={colors.primary} />
              <Text style={styles.sharePillText} numberOfLines={1}>Receta</Text>
            </Pressable>
            <Pressable
              style={[
                styles.syncPill,
                syncTone === 'warn' ? styles.syncPillWarn : styles.syncPillOk,
              ]}
              onPress={handleRefresh}
              hitSlop={6}
              accessibilityLabel="Sincronizar ahora"
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: syncTone === 'warn' ? colors.warning : colors.primary },
                ]}
              />
              <Text
                style={[
                  styles.syncPillText,
                  { color: syncTone === 'warn' ? colors.warning : colors.primary },
                ]}
                numberOfLines={1}
              >
                {syncLabel}
              </Text>
            </Pressable>
          </View>
        </ResponsiveFrame>
      </View>

      <FlatList
        data={filteredCrops}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: 158 + bottomSafe,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <ResponsiveFrame style={styles.listHeader}>
            <InstallAppBanner />
            {/* Balanced editorial typographic hero directly on #F3F1EB */}
            <View style={styles.editorialHero}>
              <View style={styles.heroLeft}>
                {profile?.username || profile?.fullName ? (
                  <Text style={styles.heroGreeting}>
                    Hola, {profile.username ? `@${profile.username}` : profile.fullName}
                  </Text>
                ) : null}
                <Text style={styles.heroLabel}>Inversión acumulada</Text>
                <View style={styles.heroAmountRow}>
                  <Text
                    style={[
                      styles.heroWhole,
                      isCompact && styles.heroWholeCompact,
                      tabularNums,
                    ]}
                  >
                    {moneyParts.whole}
                  </Text>
                  <Text style={[styles.heroCents, tabularNums]}>
                    {moneyParts.cents}
                  </Text>
                </View>
                <Text style={styles.heroMeta}>
                  {cropsList.length}{' '}
                  {cropsList.length === 1 ? 'siembra activa' : 'siembras activas'}
                  {totalTanks > 0 ? ' · Seguimiento al día' : ' · Lista para registrar'}
                </Text>
              </View>

              <View style={styles.heroMiniStat}>
                <Text style={[styles.heroMiniVal, tabularNums]}>
                  {totalTanks.toLocaleString('es-EC', { maximumFractionDigits: 1 })}
                </Text>
                <Text style={styles.heroMiniLabel}>
                  {totalTanks === 1 ? 'tanque' : 'tanques'}
                </Text>
              </View>
            </View>

            {/* Quick filter chips when useful */}
            {cropsList.length > 2 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {FILTER_TYPES.map((typeKey) => {
                  const active = typeFilter === typeKey;
                  const label = typeKey === 'all' ? 'Todas' : PROJECT_TYPE_META[typeKey].label;
                  return (
                    <Pressable
                      key={typeKey}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setTypeFilter(typeKey)}
                    >
                      <Text
                        style={[styles.filterChipText, active && styles.filterChipTextActive]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {filteredCrops.length > 0 ? (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Tus proyectos</Text>
                <Text style={[styles.sectionCount, tabularNums]}>{filteredCrops.length}</Text>
              </View>
            ) : null}
          </ResponsiveFrame>
        }
        ListEmptyComponent={
          <ResponsiveFrame>
            {cropsList.length === 0 ? (
              <View style={[styles.emptyCard, shadows.card]}>
                <Text style={styles.emptyEyebrow}>PRIMER PASO</Text>
                <Text style={styles.emptyTitle}>Empieza tu primera siembra.</Text>
                <Text style={styles.emptySub}>
                  En un minuto tendrás tus aplicaciones por tanque y costos unitarios ordenados.
                </Text>

                <View style={styles.stepsList}>
                  <View style={styles.storyStep}>
                    <Text style={[styles.storyNum, tabularNums]}>01</Text>
                    <Text style={styles.storyText}>Crea tu siembra, lote o proyecto</Text>
                  </View>
                  <View style={styles.storyStep}>
                    <Text style={[styles.storyNum, tabularNums]}>02</Text>
                    <Text style={styles.storyText}>Agrega productos por tanque o envase</Text>
                  </View>
                  <View style={styles.storyStep}>
                    <Text style={[styles.storyNum, tabularNums]}>03</Text>
                    <Text style={styles.storyText}>Sigue tu inversión real sin señal</Text>
                  </View>
                </View>

                <Pressable
                  style={[styles.emptyBtn, shadows.floating]}
                  onPress={() => router.push('/crops/new')}
                >
                  <Ionicons name="add" size={20} color={colors.textInverse} />
                  <Text style={styles.emptyBtnText}>Crear primera siembra</Text>
                </Pressable>
              </View>
            ) : (
              <View style={[styles.emptyCard, shadows.card]}>
                <Text style={styles.emptyTitle}>Sin resultados aquí.</Text>
                <Pressable style={styles.clearFilterBtn} onPress={() => setTypeFilter('all')}>
                  <Text style={styles.clearFilterText}>Ver todas</Text>
                </Pressable>
              </View>
            )}
          </ResponsiveFrame>
        }
        renderItem={({ item }) => {
          const meta = getProjectMeta(item.projectType);
          const tanksNum = Number(item.tanksTotal ?? 0);
          const subtitle = [
            meta.label,
            item.cropType,
            item.location,
            tanksNum > 0
              ? `${tanksNum.toLocaleString('es-EC', { maximumFractionDigits: 1 })} tanques`
              : null,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <ResponsiveFrame>
              <AnimatedPressable
                style={[styles.cropCard, shadows.card]}
                onPress={() => router.push(`/crops/${item.id}`)}
                scaleTo={0.98}
              >
                <View style={styles.cardRow}>
                  <View style={[styles.iconTile, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon} size={20} color={meta.color} />
                  </View>
                  <View style={styles.cardMain}>
                    <Text style={styles.cropName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.cropSub} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  </View>
                  <View style={styles.amountCol}>
                    <Text style={[styles.cropTotal, tabularNums]}>
                      {formatMoney(item.totalInvested)}
                    </Text>
                    <Text style={styles.cropCount}>
                      {item.investmentCount} {item.investmentCount === 1 ? 'reg.' : 'regs.'}
                    </Text>
                  </View>
                </View>
              </AnimatedPressable>
            </ResponsiveFrame>
          );
        }}
      />

      {/* Deep-pine floating pill CTA positioned cleanly above the bottom pill tab bar */}
      {cropsList.length > 0 ? (
        <AnimatedPressable
          style={[
            styles.fab,
            shadows.floating,
            { right: horizontalPadding, bottom: 78 + bottomSafe },
          ]}
          onPress={() => router.push('/crops/new')}
          scaleTo={0.95}
        >
          <Ionicons name="add" size={20} color={colors.surface} />
          <Text style={styles.fabText}>Nueva siembra</Text>
        </AnimatedPressable>
      ) : null}
    </ScreenFadeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  headerWrap: {
    paddingBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minWidth: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
    minWidth: 0,
  },
  sharePill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sharePillText: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.primary,
  },
  syncPill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
  },
  syncPillOk: {
    backgroundColor: colors.surfaceMuted,
  },
  syncPillWarn: {
    backgroundColor: colors.warningBg,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  syncPillText: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
  },
  listContent: {
    gap: spacing.sm,
  },
  listHeader: {
    gap: spacing.lg,
    marginBottom: spacing.xs,
  },
  editorialHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  heroLeft: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  heroMiniStat: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    minWidth: 74,
    flexShrink: 0,
  },
  heroMiniVal: {
    fontSize: 20,
    color: colors.primary,
  },
  heroMiniLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.textMuted,
  },
  heroLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textMuted,
  },
  heroGreeting: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.primary,
    marginBottom: 2,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  heroWhole: {
    fontSize: 44,
    lineHeight: 50,
    color: colors.text,
    letterSpacing: -1.4,
  },
  heroWholeCompact: {
    fontSize: 36,
    lineHeight: 42,
  },
  heroCents: {
    fontSize: 22,
    color: colors.textMuted,
    marginLeft: 1,
  },
  heroMeta: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  filterRow: {
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  filterChipText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.surface,
    fontFamily: fonts.sansBold,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  sectionTitle: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  sectionCount: {
    fontSize: 12,
    color: colors.textMuted,
  },
  cropCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMain: { flex: 1, minWidth: 0, gap: 3 },
  cropName: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.text,
  },
  cropSub: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
  },
  amountCol: { alignItems: 'flex-end', flexShrink: 0, gap: 2 },
  cropTotal: {
    fontSize: 15,
    color: colors.text,
  },
  cropCount: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.textMuted,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
  },
  emptyEyebrow: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    color: colors.accent,
    letterSpacing: 1.4,
  },
  emptyTitle: {
    fontFamily: fonts.serif,
    fontSize: 30,
    lineHeight: 34,
    color: colors.text,
  },
  emptySub: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
  },
  stepsList: {
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  storyStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
  },
  storyNum: {
    fontSize: 12,
    color: colors.primary,
  },
  storyText: {
    fontFamily: fonts.sansMedium,
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },
  emptyBtn: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  emptyBtnText: {
    fontFamily: fonts.sansBold,
    color: colors.textInverse,
    fontSize: 15,
  },
  clearFilterBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  clearFilterText: {
    fontFamily: fonts.sansBold,
    color: colors.text,
    fontSize: 13,
  },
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
  fabText: {
    fontFamily: fonts.sansBold,
    color: colors.surface,
    fontSize: 14,
  },
});
