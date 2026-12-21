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
import { fetchAdminUsers } from '../../src/lib/api';
import {
  getPwaInstallState,
  subscribePwaInstall,
  triggerNativePwaInstall,
  type PwaInstallState,
} from '../../src/lib/pwaInstall';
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

  const [pwaState, setPwaState] = useState<PwaInstallState>(() => getPwaInstallState());
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  useEffect(() => {
    const syncState = () => setPwaState(getPwaInstallState());
    syncState();
    return subscribePwaInstall(syncState);
  }, []);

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

  const formattedLastBackup = lastFullSyncAt
    ? new Date(lastFullSyncAt).toLocaleString('es-EC', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Pendiente';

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

  const handleInstallPress = async () => {
    if (pwaState.canPromptNative) {
      const outcome = await triggerNativePwaInstall();
      if (outcome === 'unavailable') {
        setInstallGuideOpen(true);
      }
      return;
    }
    setInstallGuideOpen(true);
  };

  const showInstallCard = pwaState.isWeb && !pwaState.isInstalled;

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

          {showInstallCard ? (
            <Pressable
              style={[styles.installCard, shadows.card]}
              onPress={() => void handleInstallPress()}
            >
              <View style={styles.installIconTile}>
                <Ionicons name="download-outline" size={22} color={colors.primary} />
              </View>
              <View style={styles.installInfo}>
                <Text style={styles.installTitle}>Instalar Brote en tu teléfono</Text>
                <Text style={styles.installSub}>
                  Úsala como app en tu pantalla de inicio, más rápido y sin barra del navegador.
                </Text>
              </View>
              <View style={styles.installPill}>
                <Text style={styles.installPillText}>Instalar</Text>
              </View>
            </Pressable>
          ) : null}

          <View style={[styles.menuCard, shadows.card]}>
            <Pressable style={styles.menuItem} onPress={() => router.push('/recipes/create')}>
              <View style={styles.menuLeft}>
                <View style={styles.menuIcon}>
                  <Ionicons name="share-social-outline" size={18} color={colors.primary} />
                </View>
                <Text style={styles.menuLabel} numberOfLines={1}>Crear lista compartible</Text>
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
                  <Text style={styles.menuLabel} numberOfLines={1}>Solicitudes de acceso</Text>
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
                <Text style={styles.menuLabel} numberOfLines={1}>Ver guía inicial de Brote</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={[styles.card, shadows.card]}>
            <Text style={styles.sectionTitle}>Respaldo en la nube</Text>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Estado</Text>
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
                  {isOnline ? 'Conectado' : 'Sin señal'}
                </Text>
              </View>
            </View>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Tus datos</Text>
              <Text
                style={[
                  styles.rowValueSmall,
                  {
                    color: pendingSyncCount === 0 ? colors.success : colors.warning,
                    fontFamily: fonts.sansBold,
                  },
                ]}
              >
                {pendingSyncCount === 0
                  ? 'Todo guardado'
                  : `${pendingSyncCount} ${pendingSyncCount === 1 ? 'cambio' : 'cambios'} por guardar`}
              </Text>
            </View>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Último respaldo</Text>
              <Text style={[styles.rowValueSmall, tabularNums]}>{formattedLastBackup}</Text>
            </View>

            {syncStatusMessage ? <Text style={styles.notice}>{syncStatusMessage}</Text> : null}

            <Pressable style={styles.syncBtn} onPress={syncNow} disabled={isSyncing}>
              {isSyncing ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <>
                  <Ionicons name="cloud-done-outline" size={17} color={colors.primary} />
                  <Text style={styles.syncBtnText}>Guardar respaldo ahora</Text>
                </>
              )}
            </Pressable>
          </View>

          <Pressable style={styles.signOutBtn} onPress={signOut}>
            <Ionicons name="log-out-outline" size={18} color={colors.danger} />
            <Text style={styles.signOutText}>Cerrar sesión</Text>
          </Pressable>
        </ResponsiveFrame>

        {/* Modal editar usuario */}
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

        {/* Modal guía rápida de instalación en 2 pasos */}
        <Modal
          visible={installGuideOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setInstallGuideOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable style={styles.modalBackdrop} onPress={() => setInstallGuideOpen(false)} />
            <View style={[styles.modalCard, shadows.floating]}>
              <View style={styles.guideIconCircle}>
                <Ionicons name="phone-portrait-outline" size={26} color={colors.primary} />
              </View>
              <Text style={styles.modalTitle}>Instala Brote en 2 pasos</Text>
              <Text style={styles.modalSub}>
                Quedará como una app normal en tu pantalla de inicio, sin alertas ni descargas
                pesadas.
              </Text>

              {pwaState.device === 'ios' ? (
                <View style={styles.stepsBox}>
                  <View style={styles.stepRow}>
                    <Text style={[styles.stepNum, tabularNums]}>1</Text>
                    <Text style={styles.stepText}>
                      Toca el botón <Text style={styles.stepBold}>Compartir</Text> (cuadro con flecha
                      ↑) abajo en Safari.
                    </Text>
                  </View>
                  <View style={styles.stepRow}>
                    <Text style={[styles.stepNum, tabularNums]}>2</Text>
                    <Text style={styles.stepText}>
                      Elige <Text style={styles.stepBold}>“Agregar a pantalla de inicio”</Text> y
                      toca <Text style={styles.stepBold}>Agregar</Text>.
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.stepsBox}>
                  <View style={styles.stepRow}>
                    <Text style={[styles.stepNum, tabularNums]}>1</Text>
                    <Text style={styles.stepText}>
                      Toca el menú <Text style={styles.stepBold}>(⋮)</Text> arriba a la derecha de
                      tu navegador.
                    </Text>
                  </View>
                  <View style={styles.stepRow}>
                    <Text style={[styles.stepNum, tabularNums]}>2</Text>
                    <Text style={styles.stepText}>
                      Elige <Text style={styles.stepBold}>“Instalar aplicación”</Text> o{' '}
                      <Text style={styles.stepBold}>“Agregar a pantalla principal”</Text>.
                    </Text>
                  </View>
                </View>
              )}

              <Pressable
                style={styles.guideCloseBtn}
                onPress={() => setInstallGuideOpen(false)}
              >
                <Text style={styles.guideCloseText}>Entendido</Text>
              </Pressable>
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
    gap: spacing.md,
  },
  pageTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 38,
    color: colors.text,
  },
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
  profileInfo: { flex: 1, minWidth: 0, gap: 2 },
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
    flexShrink: 0,
  },
  installCard: {
    backgroundColor: '#EBF2EC',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#CFE0D2',
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  installIconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  installInfo: { flex: 1, minWidth: 0, gap: 2 },
  installTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.primary },
  installSub: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  installPill: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexShrink: 0,
  },
  installPillText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.surface },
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
  rowValueSmall: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.text,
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
  menuLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
  modalInput: { fontFamily: fonts.sans, flex: 1, minWidth: 0, fontSize: 16, color: colors.text },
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
  guideIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EBF2EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepsBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    color: colors.surface,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 24,
    overflow: 'hidden',
    flexShrink: 0,
  },
  stepText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  stepBold: { fontFamily: fonts.sansBold, color: colors.text },
  guideCloseBtn: {
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  guideCloseText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.surface },
});
