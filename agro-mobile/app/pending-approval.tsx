import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BrandMark } from '../src/components/BrandMark';
import { useAuthStore } from '../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../src/theme/tokens';

export default function PendingApprovalScreen() {
  const { user, profile, refreshProfile, signOut } = useAuthStore();
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const isRejected = profile?.approvalStatus === 'rejected';

  const handleCheck = async () => {
    setChecking(true);
    setNotice(null);
    const updated = await refreshProfile();
    setChecking(false);

    if (updated?.approvalStatus === 'pending') {
      setNotice('Tu solicitud sigue en revisión. Intenta nuevamente en unos minutos.');
    } else if (updated?.approvalStatus === 'rejected') {
      setNotice('Tu solicitud no fue aprobada por el administrador.');
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.container,
        {
          paddingHorizontal: horizontalPadding,
          paddingTop: topSafe + spacing.xl,
          paddingBottom: bottomSafe + spacing.xl,
        },
      ]}
    >
      <ResponsiveFrame style={styles.frame}>
        <BrandMark size="md" />

        <View style={[styles.card, shadows.card]}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: isRejected ? colors.dangerBg : colors.warningBg },
            ]}
          >
            <Ionicons
              name={isRejected ? 'close-circle-outline' : 'time-outline'}
              size={30}
              color={isRejected ? colors.danger : '#A67A28'}
            />
          </View>

          <Text style={styles.eyebrow}>
            {isRejected ? 'ACCESO NO APROBADO' : 'SOLICITUD EN REVISIÓN'}
          </Text>
          <Text style={styles.title}>
            {isRejected
              ? 'Tu cuenta no pudo activarse.'
              : 'Tu acceso está pendiente de aprobación.'}
          </Text>
          <Text style={styles.body}>
            {isRejected
              ? 'Si crees que es un error, contacta al administrador de Brote para revisar tu solicitud.'
              : 'Brote es un espacio privado. Apenas el administrador apruebe tu cuenta podrás registrar siembras y mezclas.'}
          </Text>

          <View style={styles.identityBox}>
            <Text style={styles.identityLabel}>Cuenta registrada</Text>
            <Text style={styles.identityUsername}>
              {profile?.username ? `@${profile.username}` : 'Sin usuario asignado'}
            </Text>
            <Text style={styles.identityEmail}>{user?.email ?? profile?.email ?? ''}</Text>
          </View>

          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <Pressable
            style={[styles.primaryBtn, shadows.floating]}
            onPress={handleCheck}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator color={colors.surface} />
            ) : (
              <>
                <Ionicons name="refresh-outline" size={18} color={colors.surface} />
                <Text style={styles.primaryBtnText}>Verificar estado</Text>
              </>
            )}
          </Pressable>

          <Pressable style={styles.secondaryBtn} onPress={signOut}>
            <Ionicons name="log-out-outline" size={17} color={colors.textSecondary} />
            <Text style={styles.secondaryBtnText}>Cerrar sesión</Text>
          </Pressable>
        </View>
      </ResponsiveFrame>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  container: { flexGrow: 1, justifyContent: 'center' },
  frame: { gap: spacing.xl },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  eyebrow: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.3,
    color: colors.accent,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 32,
    lineHeight: 36,
    color: colors.text,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  identityBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 2,
    marginTop: spacing.xs,
  },
  identityLabel: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.textMuted },
  identityUsername: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text },
  identityEmail: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSecondary },
  notice: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.primary,
    backgroundColor: colors.accentSoft,
    padding: spacing.md,
    borderRadius: radii.sm,
  },
  primaryBtn: {
    minHeight: 52,
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryBtnText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.surface },
  secondaryBtn: {
    minHeight: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  secondaryBtnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.textSecondary },
});
