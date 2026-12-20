import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { BrandMark } from '../src/components/BrandMark';
import { FadeSlideIn } from '../src/components/Motion';
import { useAuthStore } from '../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../src/theme/tokens';

interface SlideItem {
  key: string;
  image: ImageSourcePropType;
  title: string;
  body: string;
}

const SLIDES: SlideItem[] = [
  {
    key: 'story',
    image: require('../assets/onboarding/step1.jpg'),
    title: 'Cada siembra tiene su historia.',
    body: 'Reúne siembras, lotes o proyectos en un espacio tranquilo y mira al instante cuánto llevas invertido.',
  },
  {
    key: 'tanks',
    image: require('../assets/onboarding/step2.jpg'),
    title: 'Mezclas y tanques, sin calculadora aparte.',
    body: 'Elige cualquier producto del catálogo por presentación y obtén el costo exacto por tanque y por ml o gramo.',
  },
  {
    key: 'offline',
    image: require('../assets/onboarding/step3.jpg'),
    title: 'Contigo en el campo, incluso sin señal.',
    body: 'Registra fumigaciones y gastos aunque no tengas cobertura. Brote los guarda y sincroniza al volver la conexión.',
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);
  const { horizontalPadding, topSafe, bottomSafe, height, isCompact } = useResponsive();
  const [index, setIndex] = useState(0);

  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;
  const artHeight = Math.min(Math.max(Math.round(height * 0.36), 220), 340);

  const finish = () => {
    completeOnboarding();
    router.replace('/(tabs)/crops');
  };

  const handleNext = () => {
    if (isLast) {
      finish();
    } else {
      setIndex((prev) => prev + 1);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: topSafe + spacing.lg,
            paddingHorizontal: horizontalPadding,
            paddingBottom: spacing.xl,
          },
        ]}
        bounces={false}
      >
        <ResponsiveFrame style={styles.frame}>
          {/* Top editorial bar */}
          <View style={styles.topRow}>
            <BrandMark size="sm" />
            <Pressable
              onPress={finish}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Saltar guía inicial"
            >
              <Text style={styles.skipText}>Saltar</Text>
            </Pressable>
          </View>

          {/* Editorial artwork frame */}
          <View style={styles.storySection}>
            <FadeSlideIn triggerKey={slide.key} offsetY={10} duration={240}>
              <View style={[styles.artFrame, { height: artHeight }]}>
                <Image
                  source={slide.image}
                  style={styles.artImage}
                  resizeMode="contain"
                />
              </View>
            </FadeSlideIn>

            {/* Minimalist progress dashes */}
            <View style={styles.progressRow}>
              {SLIDES.map((s, i) => {
                const active = i === index;
                return (
                  <Pressable
                    key={s.key}
                    onPress={() => setIndex(i)}
                    hitSlop={8}
                    style={[styles.dash, active && styles.dashActive]}
                  />
                );
              })}
            </View>

            {/* Editorial serif headline & calm sans body */}
            <FadeSlideIn triggerKey={`copy-${slide.key}`} offsetY={8} duration={220}>
              <View style={styles.copyBlock}>
                <Text style={[styles.title, isCompact && styles.titleCompact]}>
                  {slide.title}
                </Text>
                <Text style={styles.body}>{slide.body}</Text>
              </View>
            </FadeSlideIn>
          </View>
        </ResponsiveFrame>
      </ScrollView>

      {/* Thumb-zone dark-ink pill CTA */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: bottomSafe + spacing.md,
          },
        ]}
      >
        <ResponsiveFrame style={styles.actionsRow}>
          {index > 0 ? (
            <Pressable
              style={styles.backBtn}
              onPress={() => setIndex((prev) => prev - 1)}
              accessibilityLabel="Anterior"
            >
              <Ionicons name="arrow-back" size={20} color={colors.text} />
            </Pressable>
          ) : null}

          <Pressable style={[styles.primaryBtn, shadows.floating]} onPress={handleNext}>
            <Text style={styles.primaryBtnText}>
              {isLast ? 'Empezar con Brote' : 'Continuar'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={colors.textInverse} />
          </Pressable>
        </ResponsiveFrame>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  scrollContent: {
    flexGrow: 1,
  },
  frame: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.xl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skipText: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.textMuted,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  storySection: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.xl,
  },
  artFrame: {
    width: '100%',
    backgroundColor: colors.paperArt,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
  artImage: {
    width: '100%',
    height: '100%',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dash: {
    width: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  dashActive: {
    width: 28,
    backgroundColor: colors.text,
  },
  copyBlock: {
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 38,
    lineHeight: 42,
    color: colors.text,
    letterSpacing: -0.4,
  },
  titleCompact: {
    fontSize: 32,
    lineHeight: 36,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 23,
    color: colors.textSecondary,
  },
  bottomBar: {
    backgroundColor: colors.surface,
    paddingTop: spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  backBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  primaryBtnText: {
    fontFamily: fonts.sansBold,
    color: colors.textInverse,
    fontSize: 15,
  },
});
