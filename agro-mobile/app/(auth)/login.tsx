import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { BrandMark } from '../../src/components/BrandMark';
import { InstallAppBanner } from '../../src/components/InstallAppBanner';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../../src/theme/tokens';

export default function LoginScreen() {
  const signIn = useAuthStore((s) => s.signIn);
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      setError('Ingresa tu correo o usuario y contraseña');
      return;
    }

    setLoading(true);
    setError(null);
    const result = await signIn(identifier, password);
    setLoading(false);

    if (result.error) {
      setError(result.error);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: topSafe + spacing.xl,
            paddingBottom: bottomSafe + spacing.xl,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <ResponsiveFrame style={styles.frame}>
          <View style={styles.brandBox}>
            <BrandMark size="lg" />
            <Text style={styles.headline}>Tu campo, contado con calma.</Text>
            <Text style={styles.subtitle}>
              Registra siembras, mezclas por tanque y costos reales, incluso sin señal.
            </Text>
          </View>

          <View style={[styles.card, shadows.card]}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Correo o nombre de usuario</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="person-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  keyboardType="default"
                  placeholder="tu@correo.com o @usuario"
                  placeholderTextColor={colors.textMuted}
                  value={identifier}
                  onChangeText={setIdentifier}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Contraseña</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={styles.input}
                  secureTextEntry={!showPassword}
                  placeholder="Tu contraseña"
                  placeholderTextColor={colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                  accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.primaryBtn, shadows.floating]}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <>
                  <Text style={styles.primaryBtnText}>Entrar</Text>
                  <Ionicons name="arrow-forward" size={18} color={colors.surface} />
                </>
              )}
            </Pressable>
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>¿Aún no tienes cuenta? </Text>
            <Link href="/(auth)/register" style={styles.link}>
              Crear cuenta
            </Link>
          </View>

          <InstallAppBanner />
        </ResponsiveFrame>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.surface },
  container: { flexGrow: 1, justifyContent: 'center' },
  frame: { gap: spacing.xl },
  brandBox: { gap: spacing.sm },
  headline: {
    fontFamily: fonts.serif,
    fontSize: 36,
    lineHeight: 40,
    color: colors.text,
    letterSpacing: -0.4,
    marginTop: spacing.xs,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.lg,
  },
  fieldGroup: { gap: spacing.sm },
  label: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textSecondary },
  inputWrap: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  input: {
    fontFamily: fonts.sans,
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    fontSize: 16,
    color: colors.text,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerBg,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  errorText: { fontFamily: fonts.sansMedium, flex: 1, color: colors.danger, fontSize: 13 },
  primaryBtn: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryBtnText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 15 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  footerText: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 14 },
  link: { fontFamily: fonts.sansBold, color: colors.primary, fontSize: 14 },
});
