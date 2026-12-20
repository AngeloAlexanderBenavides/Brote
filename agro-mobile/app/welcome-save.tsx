import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandMark } from '../src/components/BrandMark';
import { AnimatedPressable, FadeSlideIn, ScreenFadeView } from '../src/components/Motion';
import { useAuthStore } from '../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../src/theme/tokens';

const EDITORIAL_POINTS = [
  {
    index: '01',
    title: 'Guarda esta referencia en tu cuenta',
    body: 'Conserva la mezcla o el historial completo para volver a revisarlo cuando lo necesites.',
  },
  {
    index: '02',
    title: 'Lleva tus propios costos por tanque',
    body: 'Calcula envases exactos, registra cada fumigación y controla lo invertido en cada lote.',
  },
  {
    index: '03',
    title: 'Funciona incluso sin señal en el campo',
    body: 'Tus siembras se guardan en el teléfono y se respaldan en la nube al recuperar conexión.',
  },
];

export default function WelcomeSaveScreen() {
  const { type, code, title } = useLocalSearchParams<{
    type?: string;
    code?: string;
    title?: string;
  }>();
  const router = useRouter();
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();
  const setPendingReturnPath = useAuthStore((s) => s.setPendingReturnPath);

  const isCrop = type === 'crop';
  const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
  const returnPath = cleanCode ? `/${isCrop ? 'c' : 'r'}/${cleanCode}` : '/(tabs)/crops';
  const safeTitle =
    typeof title === 'string' && title.trim()
      ? title.trim()
      : isCrop
        ? 'esta siembra'
        : 'esta lista';

  const handleContinueBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (cleanCode) {
      router.replace(returnPath as '/(tabs)/crops');
      return;
    }
    router.replace('/(auth)/login');
  };

  const handleGoAuth = (mode: 'login' | 'register') => {
    if (cleanCode) {
      setPendingReturnPath(returnPath);
    }
    router.push(mode === 'register' ? '/(auth)/register' : '/(auth)/login');
  };

  return (
    <ScreenFadeView style={styles.screen}>
      <View
        style={[
          styles.headerWrap,
          { paddingTop: topSafe + spacing.sm, paddingHorizontal: horizontalPadding },
        ]}
      >
        <ResponsiveFrame style={styles.headerRow}>
          <Pressable
            onPress={handleContinueBack}
            style={styles.iconBtn}
            hitSlop={8}
            accessibilityLabel="Volver"
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </Pressable>
          <BrandMark size="sm" />
          <View style={styles.headerSpacer} />
        </ResponsiveFrame>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: bottomSafe + spacing.xxl,
          },
        ]}
      >
        <ResponsiveFrame style={styles.frame}>
          <FadeSlideIn offsetY={10} duration={280}>
            <View style={styles.hero}>
              <View style={styles.eyebrowPill}>
                <Ionicons
                  name={isCrop ? 'leaf-outline' : 'bookmark-outline'}
                  size={13}
                  color={colors.primary}
                />
                <Text style={styles.eyebrowText}>
                  {isCrop ? 'Siembra compartida' : 'Lista interactiva'}
                </Text>
              </View>

              <Text style={styles.title}>
                Guarda “{safeTitle}” en tu cuaderno de Brote
              </Text>
              <Text style={styles.subtitle}>
                Brote es un espacio privado para productores y técnicos: te ayuda a organizar
                insumos, dosis por tanque e inversiones de campo en un solo lugar.
              </Text>
            </View>
          </FadeSlideIn>

          <FadeSlideIn offsetY={14} duration={300}>
            <View style={[styles.pointsCard, shadows.card]}>
              {EDITORIAL_POINTS.map((item, idx) => (
                <View
                  key={item.index}
                  style={[
                    styles.pointRow,
                    idx < EDITORIAL_POINTS.length - 1 && styles.pointRowBorder,
                  ]}
                >
                  <Text style={styles.pointIndex}>{item.index}</Text>
                  <View style={styles.pointCopy}>
                    <Text style={styles.pointTitle}>{item.title}</Text>
                    <Text style={styles.pointBody}>{item.body}</Text>
                  </View>
                </View>
              ))}
            </View>
          </FadeSlideIn>

          <FadeSlideIn offsetY={12} duration={300}>
            <View style={styles.noteBox}>
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
              <Text style={styles.noteText}>
                Puedes crear tu cuenta en menos de un minuto. Una vez aprobada tu solicitud,
                volverás directo a “{safeTitle}” para guardarla.
              </Text>
            </View>
          </FadeSlideIn>

          <FadeSlideIn offsetY={12} duration={300}>
            <View style={styles.actions}>
              <AnimatedPressable
                style={[styles.primaryBtn, shadows.floating]}
                onPress={() => handleGoAuth('register')}
              >
                <Text style={styles.primaryBtnText}>Crear cuenta en Brote</Text>
                <Ionicons name="arrow-forward" size={17} color={colors.surface} />
              </AnimatedPressable>

              <AnimatedPressable
                style={styles.secondaryBtn}
                onPress={() => handleGoAuth('login')}
              >
                <Text style={styles.secondaryBtnText}>Ya tengo cuenta · Entrar</Text>
              </AnimatedPressable>

              <Pressable style={styles.ghostBtn} onPress={handleContinueBack}>
                <Text style={styles.ghostBtnText}>Seguir viendo sin cuenta</Text>
              </Pressable>
            </View>
          </FadeSlideIn>
        </ResponsiveFrame>
      </ScrollView>
    </ScreenFadeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  headerWrap: {
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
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
  headerSpacer: { width: 38 },
  scrollContent: { paddingTop: spacing.xl },
  frame: { gap: spacing.lg },
  hero: { gap: spacing.sm },
  eyebrowPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  eyebrowText: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    color: colors.primary,
    letterSpacing: 0.3,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 38,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  pointsCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  pointRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
  },
  pointIndex: {
    fontFamily: fonts.monoBold,
    fontSize: 12,
    color: colors.accent,
    paddingTop: 2,
    width: 24,
  },
  pointCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pointTitle: {
    fontFamily: fonts.sansBold,
    fontSize: 14,
    color: colors.text,
  },
  pointBody: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  noteText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    lineHeight: 18,
    color: colors.primary,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryBtn: {
    minHeight: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  primaryBtnText: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.surface,
  },
  secondaryBtn: {
    minHeight: 50,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: fonts.sansBold,
    fontSize: 14,
    color: colors.text,
  },
  ghostBtn: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textMuted,
  },
});
