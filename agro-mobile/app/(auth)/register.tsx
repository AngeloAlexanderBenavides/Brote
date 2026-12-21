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
import { isValidUsername, useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../../src/theme/tokens';

export default function RegisterScreen() {
  const signUp = useAuthStore((s) => s.signUp);
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleRegister = async () => {
    setError(null);
    setNotice(null);

    if (!username.trim() || !email.trim() || !password) {
      setError('Completa todos los campos');
      return;
    }
    if (!isValidUsername(username)) {
      setError(
        'El nombre de usuario debe tener entre 3 y 30 caracteres (letras, números, punto, guion o guion bajo).'
      );
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden');
      return;
    }

    setLoading(true);
    const result = await signUp(email, password, username);
    setLoading(false);

    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.needsConfirmation) {
      setNotice(
        'Solicitud enviada. Confirma tu correo y espera a que el administrador apruebe tu acceso.'
      );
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
            <BrandMark size="md" />
            <Text style={styles.headline}>Crea tu espacio en Brote.</Text>
            <Text style={styles.subtitle}>
              Tus siembras, mezclas e inversiones quedan privadas y listas para trabajar offline.
            </Text>
          </View>

          <View style={[styles.card, shadows.card]}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Nombre de usuario</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="at-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  placeholder="ej. angelo_campo"
                  placeholderTextColor={colors.textMuted}
                  value={username}
                  onChangeText={setUsername}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Correo electrónico</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="mail-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  placeholder="tu@correo.com"
                  placeholderTextColor={colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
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
                  placeholder="Mínimo 6 caracteres"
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

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Confirmar contraseña</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={styles.input}
                  secureTextEntry={!showPassword}
                  placeholder="Repite tu contraseña"
                  placeholderTextColor={colors.textMuted}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
              </View>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {notice ? (
              <View style={styles.noticeBox}>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.primaryBtn, shadows.floating]}
              onPress={handleRegister}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <>
                  <Text style={styles.primaryBtnText}>Crear cuenta</Text>
                  <Ionicons name="arrow-forward" size={18} color={colors.surface} />
                </>
              )}
            </Pressable>

            <Text style={styles.approvalNote}>
              El acceso a Brote es privado: al registrarte el administrador revisará y aprobará tu
              cuenta.
            </Text>
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>¿Ya tienes cuenta? </Text>
            <Link href="/(auth)/login" style={styles.link}>
              Inicia sesión
            </Link>
          </View>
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
    fontSize: 34,
    lineHeight: 38,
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
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successBg,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  noticeText: { fontFamily: fonts.sansMedium, flex: 1, color: colors.success, fontSize: 13 },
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
  approvalNote: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    textAlign: 'center',
  },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  footerText: { fontFamily: fonts.sans, color: colors.textMuted, fontSize: 14 },
  link: { fontFamily: fonts.sansBold, color: colors.primary, fontSize: 14 },
});
