import React, { useEffect, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { BrandMark } from '../../src/components/BrandMark';
import { ScreenFadeView } from '../../src/components/Motion';
import { API_BASE_URL, fetchAdminUsers } from '../../src/lib/api';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing, tabularNums } from '../../src/theme/tokens';

export default function ProfileScreen() {
  const router = useRouter();
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();
  const {
    user,
    profile,
    isOnline,
    isSyncing,
    pendingSyncCount,
    lastFullSyncAt,
    lastCatalogSyncAt,
    syncStatusMessage,
    syncNow,
    updateUsername,
    resetOnboarding,
    signOut,
  } = useAuthStore();

  const [pendingUsersCount, setPendingUsersCount] = useState<number>(0);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.role !== 'admin') return;
    let active = true;
    fetchAdminUsers()
      .then((res) => {
        if (!active) return;
        const count = res.users.filter((u) => u.approvalStatus === 'pending').length;
        setPendingUsersCount(count);
      })
      .catch(() => {
        // ignore offline
      });
    return () => {
      active = false;
    };
  }, [profile?.role]);

  const formattedFullSync = lastFullSyncAt
    ? new Date(lastFullSyncAt).toLocaleString('es-EC')
    : 'Aún no ejecutada';

  const formattedCatSync = lastCatalogSyncAt
    ? new Date(lastCatalogSyncAt).toLocaleString('es-EC')
    : 'LP Agrícola listo offline';

  const displayName = profile?.username
    ? `@${profile.username}`
    : profile?.fullName?.trim() || 'Productor';

  const initialsSource = profile?.username || profile?.fullName || user?.email || 'BR';
  const initials = initialsSource.replace(/^@/, '').slice(0, 2).toUpperCase();

  const openEditUsername = () => {
    setUsernameDraft(profile?.username ?? '');
    setUsernameError(null);
    setEditModalOpen(true);
  };

  const handleSaveUsername = async () => {
    setSavingUsername(true);
    setUsernameError(null);
    const res = await updateUsername(usernameDraft);
    setSavingUsername(false);
    if (res.error) {
      setUsernameError(res.error);
      return;
    }
    setEditModalOpen(false);
  };

  const handleReplayOnboarding = () => {
    resetOnboarding();
    router.push('/onboarding');
  };

  return (
    <ScreenFadeView style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: topSafe + spacing.md,
            paddingHorizontal: horizontalPadding,
            paddingBottom: 120 + bottomSafe,
          },
        ]}
      >
      <ResponsiveFrame style={styles.frame}>
        <View style={styles.header}>
          <Text style={styles.pageTitle}>Perfil</Text>
          <BrandMark size="sm" showWordmark={false} />
        </View>

        <View style={[styles.profileCard, shadows.card]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.usernameTitle} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {user?.email ?? 'Sin sesión'}
            </Text>
            {profile?.role === 'admin' ? (
              <View style={styles.adminBadge}>
                <Text style={styles.adminBadgeText}>Administrador</Text>
              </View>
            ) : null}
          </View>
          <Pressable
            style={styles.editIconBtn}
            onPress={openEditUsername}
            hitSlop={8}
            accessibilityLabel="Editar nombre de usuario"
          >
            <Ionicons name="pencil-outline" size={17} color={colors.primary} />
          </Pressable>
        </View>

        <View style={[styles.menuCard, shadows.card]}>
          <Pressable style={styles.menuItem} onPress={() => router.push('/recipes/create')}>
            <View style={styles.menuLeft}>
              <View style={styles.menuIcon}>
                <Ionicons name="share-social-outline" size={18} color={colors.primary} />
              </View>
              <Text style={styles.menuLabel}>Crear lista compartible</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          {profile?.role === 'admin' ? (
            <Pressable
              style={[styles.menuItem, styles.menuDivider]}
              onPress={() => router.push('/admin/users')}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.menuIcon, { backgroundColor: colors.accentSoft }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
                </View>
                <Text style={styles.menuLabel}>Solicitudes de acceso</Text>
              </View>
              <View style={styles.menuRight}>
                {pendingUsersCount > 0 ? (
                  <View style={styles.pendingCountBadge}>
                    <Text style={[styles.pendingCountText, tabularNums]}>{pendingUsersCount}</Text>
                  </View>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.menuItem, styles.menuDivider]}
            onPress={handleReplayOnboarding}
          >
            <View style={styles.menuLeft}>
              <View style={styles.menuIcon}>
                <Ionicons name="book-outline" size={18} color={colors.primary} />
              </View>
              <Text style={styles.menuLabel}>Ver guía inicial de Brote</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        <View style={[styles.card, shadows.card]}>
          <Text style={styles.sectionTitle}>Sincronización</Text>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Conexión</Text>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: isOnline ? colors.successBg : colors.warningBg },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isOnline ? colors.success : colors.warning },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: isOnline ? colors.success : colors.warning },
                ]}
              >
                {isOnline ? 'En línea' : 'Sin conexión'}
              </Text>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Cambios pendientes</Text>
            <Text style={[styles.rowValue, tabularNums]}>{pendingSyncCount}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Última sincronización</Text>
            <Text style={styles.rowValueSmall}>{formattedFullSync}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Catálogo local</Text>
            <Text style={styles.rowValueSmall}>{formattedCatSync}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Servidor</Text>
            <Text style={styles.rowValueSmall}>{API_BASE_URL}</Text>
          </View>

          {syncStatusMessage ? <Text style={styles.notice}>{syncStatusMessage}</Text> : null}

          <Pressable style={styles.syncBtn} onPress={syncNow} disabled={isSyncing}>
            {isSyncing ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                <Ionicons name="sync-outline" size={17} color={colors.primary} />
                <Text style={styles.syncBtnText}>Sincronizar ahora</Text>
              </>
            )}
          </Pressable>
        </View>

        <Pressable style={styles.signOutBtn} onPress={signOut}>
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={styles.signOutText}>Cerrar sesión</Text>
        </Pressable>
      </ResponsiveFrame>

      <Modal
        visible={editModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setEditModalOpen(false)} />
          <View style={[styles.modalCard, shadows.floating]}>
            <Text style={styles.modalTitle}>Nombre de usuario</Text>
            <Text style={styles.modalSub}>
              Así aparecerás en tus saludos y listas compartidas.
            </Text>
            <View style={styles.modalInputWrap}>
              <Ionicons name="at-outline" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.modalInput}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="ej. angelo_campo"
                placeholderTextColor={colors.textMuted}
                value={usernameDraft}
                onChangeText={setUsernameDraft}
              />
            </View>
            {usernameError ? <Text style={styles.modalError}>{usernameError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setEditModalOpen(false)}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={styles.modalSaveBtn}
                onPress={handleSaveUsername}
                disabled={savingUsername}
              >
                {savingUsername ? (
                  <ActivityIndicator color={colors.surface} />
                ) : (
                  <Text style={styles.modalSaveText}>Guardar</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </ScrollView>
    </ScreenFadeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  container: { flexGrow: 1 },
  frame: { gap: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, color: colors.text },
  profileCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 16 },
  profileInfo: { flex: 1, gap: 2 },
  usernameTitle: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  adminBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    marginTop: 4,
  },
  adminBadgeText: { fontFamily: fonts.sansBold, fontSize: 10, color: colors.primary },
  editIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rowLabel: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSecondary },
  rowValue: { fontSize: 15, color: colors.text },
  rowValueSmall: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.textSecondary,
    flexShrink: 1,
    textAlign: 'right',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: fonts.sansBold, fontSize: 12 },
  notice: {
    fontFamily: fonts.sansMedium,
    backgroundColor: colors.accentSoft,
    color: colors.primary,
    padding: spacing.md,
    borderRadius: radii.sm,
    fontSize: 12,
  },
  syncBtn: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  syncBtnText: { fontFamily: fonts.sansBold, color: colors.primary, fontSize: 14 },
  menuCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  menuItem: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  menuRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pendingCountBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  pendingCountText: { fontSize: 11, color: colors.surface },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.text },
  signOutBtn: {
    minHeight: 52,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#E8C5C2',
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  signOutText: { fontFamily: fonts.sansBold, color: colors.danger, fontSize: 14 },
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
  },
  modalTitle: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  modalSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  modalInputWrap: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  modalInput: { fontFamily: fonts.sans, flex: 1, fontSize: 15, color: colors.text },
  modalError: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.danger },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  modalCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.textSecondary },
  modalSaveBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.surface },
});
