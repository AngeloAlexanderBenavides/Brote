import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { fetchAdminUsers, setUserApproval, type AdminUserRow } from '../../src/lib/api';
import { FadeSlideIn, SlidingSegmentedControl } from '../../src/components/Motion';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing, tabularNums } from '../../src/theme/tokens';

type TabKey = 'pending' | 'approved' | 'rejected';

export default function AdminUsersScreen() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { horizontalPadding, bottomSafe } = useResponsive();

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('pending');

  const loadUsers = useCallback(async () => {
    try {
      setError(null);
      const res = await fetchAdminUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las solicitudes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadUsers();
    }, [loadUsers])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadUsers();
    setRefreshing(false);
  };

  const handleDecision = async (target: AdminUserRow, nextStatus: 'approved' | 'rejected') => {
    setBusyId(target.id);
    setError(null);
    try {
      const res = await setUserApproval(target.id, nextStatus);
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const u of users) {
      if (u.approvalStatus === 'pending') pending += 1;
      else if (u.approvalStatus === 'approved') approved += 1;
      else rejected += 1;
    }
    return { pending, approved, rejected };
  }, [users]);

  const filtered = useMemo(
    () => users.filter((u) => u.approvalStatus === tab),
    [users, tab]
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.tabsWrap, { paddingHorizontal: horizontalPadding }]}>
        <ResponsiveFrame>
          <SlidingSegmentedControl<TabKey>
            options={[
              { key: 'pending', label: `Pendientes (${counts.pending})` },
              { key: 'approved', label: `Aprobados (${counts.approved})` },
              { key: 'rejected', label: `Rechazados (${counts.rejected})` },
            ]}
            value={tab}
            onChange={setTab}
          />
        </ResponsiveFrame>
      </View>

      {error ? (
        <View style={[styles.errorWrap, { paddingHorizontal: horizontalPadding }]}>
          <ResponsiveFrame>
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={17} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          </ResponsiveFrame>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FadeSlideIn triggerKey={tab} offsetY={6} duration={200} style={{ flex: 1 }}>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.xl },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <ResponsiveFrame>
              <View style={[styles.emptyCard, shadows.card]}>
                <Text style={styles.emptyTitle}>
                  {tab === 'pending'
                    ? 'Sin solicitudes pendientes.'
                    : tab === 'approved'
                      ? 'Sin usuarios aprobados.'
                      : 'Sin solicitudes rechazadas.'}
                </Text>
                <Text style={styles.emptySub}>
                  Cuando alguien cree una cuenta nueva en Brote aparecerá aquí para que la apruebes.
                </Text>
              </View>
            </ResponsiveFrame>
          }
          renderItem={({ item }) => {
            const isSelf = item.id === currentUserId;
            const isBusy = busyId === item.id;
            const display = item.username ? `@${item.username}` : item.fullName || 'Sin usuario';
            const dateLabel = new Date(item.createdAt).toLocaleDateString('es-EC', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });

            return (
              <ResponsiveFrame>
                <View style={[styles.card, shadows.card]}>
                  <View style={styles.cardTop}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {display.replace(/^@/, '').slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.userInfo}>
                      <View style={styles.nameRow}>
                        <Text style={styles.username} numberOfLines={1}>
                          {display}
                        </Text>
                        {item.role === 'admin' ? (
                          <View style={styles.rolePill}>
                            <Text style={styles.rolePillText}>Admin</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.email} numberOfLines={1}>
                        {item.email}
                      </Text>
                      <Text style={[styles.dateText, tabularNums]}>Registrado el {dateLabel}</Text>
                    </View>
                  </View>

                  {!isSelf ? (
                    <View style={styles.actionsRow}>
                      {item.approvalStatus !== 'approved' ? (
                        <Pressable
                          style={styles.approveBtn}
                          disabled={isBusy}
                          onPress={() => handleDecision(item, 'approved')}
                        >
                          {isBusy ? (
                            <ActivityIndicator size="small" color={colors.surface} />
                          ) : (
                            <>
                              <Ionicons name="checkmark" size={16} color={colors.surface} />
                              <Text style={styles.approveText}>Aprobar</Text>
                            </>
                          )}
                        </Pressable>
                      ) : null}
                      {item.approvalStatus !== 'rejected' ? (
                        <Pressable
                          style={styles.rejectBtn}
                          disabled={isBusy}
                          onPress={() => handleDecision(item, 'rejected')}
                        >
                          <Ionicons name="close" size={16} color={colors.danger} />
                          <Text style={styles.rejectText}>Rechazar</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </ResponsiveFrame>
            );
          }}
        />
        </FadeSlideIn>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  tabsWrap: { paddingTop: spacing.sm, paddingBottom: spacing.md },
  tabsSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: 4,
    gap: 2,
  },
  tabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabBtnActive: { backgroundColor: colors.card },
  tabText: { fontFamily: fonts.sansMedium, fontSize: 11, color: colors.textMuted },
  tabTextActive: { fontFamily: fonts.sansBold, color: colors.text },
  errorWrap: { marginBottom: spacing.sm },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerBg,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  errorText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.danger, flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { gap: spacing.sm },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.surface },
  userInfo: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  username: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  rolePill: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radii.pill,
  },
  rolePillText: { fontFamily: fonts.sansBold, fontSize: 10, color: colors.primary },
  email: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSecondary },
  dateText: { fontSize: 11, color: colors.textMuted },
  actionsRow: { flexDirection: 'row', gap: spacing.sm },
  approveBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  approveText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.surface },
  rejectBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#E8C5C2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  rejectText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.danger },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.xs,
    alignItems: 'center',
  },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, textAlign: 'center' },
  emptySub: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
});
