import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  InstrumentSerif_400Regular,
  InstrumentSerif_400Regular_Italic,
} from '@expo-google-fonts/instrument-serif';
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BrandMark } from '../src/components/BrandMark';
import { initPwaInstallListener } from '../src/lib/pwaInstall';
import { useAuthStore } from '../src/stores/useAuthStore';
import { colors, fonts, spacing } from '../src/theme/tokens';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const {
    isReady,
    session,
    offlineAuthorized,
    profile,
    pendingReturnPath,
    setPendingReturnPath,
    hasCompletedOnboarding,
    bootstrap,
  } = useAuthStore();

  const [fontsLoaded, fontError] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });

  useEffect(() => {
    initPwaInstallListener();
    void bootstrap();
  }, [bootstrap]);

  const appReady = isReady && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    if (!appReady) return;
    const topSegment = segments[0];

    // Las listas (/r/[code]), cultivos compartidos (/c/[code]) y bienvenida (/welcome-save) son públicos
    if (topSegment === 'r' || topSegment === 'c' || topSegment === 'welcome-save') return;

    const inAuthGroup = topSegment === '(auth)';
    const inOnboarding = topSegment === 'onboarding';
    const inPending = topSegment === 'pending-approval';
    const hasAccess = Boolean(session || offlineAuthorized);

    if (!hasAccess && !inAuthGroup) {
      router.replace('/(auth)/login');
      return;
    }

    if (hasAccess && profile && profile.approvalStatus !== 'approved') {
      if (!inPending) {
        router.replace('/pending-approval');
      }
      return;
    }

    if (hasAccess && (!profile || profile.approvalStatus === 'approved')) {
      if (!hasCompletedOnboarding && !inOnboarding) {
        router.replace('/onboarding');
      } else if (hasCompletedOnboarding && (inAuthGroup || inOnboarding || inPending)) {
        if (pendingReturnPath) {
          const target = pendingReturnPath;
          setPendingReturnPath(null);
          router.replace(target as '/(tabs)/crops');
        } else {
          router.replace('/(tabs)/crops');
        }
      }
    }
  }, [
    appReady,
    session,
    offlineAuthorized,
    profile,
    pendingReturnPath,
    setPendingReturnPath,
    hasCompletedOnboarding,
    segments,
    router,
  ]);

  if (!appReady) {
    return (
      <SafeAreaProvider>
        <View style={styles.loader}>
          <StatusBar style="dark" />
          <BrandMark size="lg" />
          <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
          <Text style={styles.loaderText}>Preparando Brote…</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerTitleStyle: {
            fontFamily: fonts.sansBold,
            fontSize: 17,
            color: colors.text,
          },
          contentStyle: { backgroundColor: colors.surface },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen
          name="pending-approval"
          options={{ headerShown: false, animation: 'fade_from_bottom' }}
        />
        <Stack.Screen name="admin/users" options={{ title: 'Solicitudes de acceso' }} />
        <Stack.Screen
          name="r/[code]"
          options={{ headerShown: false, animation: 'fade_from_bottom' }}
        />
        <Stack.Screen
          name="c/[code]"
          options={{ headerShown: false, animation: 'fade_from_bottom' }}
        />
        <Stack.Screen
          name="welcome-save"
          options={{ headerShown: false, animation: 'fade_from_bottom' }}
        />
        <Stack.Screen
          name="recipes/create"
          options={{ title: 'Crear receta compartible', animation: 'fade_from_bottom' }}
        />
        <Stack.Screen
          name="crops/new"
          options={{ headerShown: false, animation: 'fade_from_bottom' }}
        />
        <Stack.Screen name="crops/[id]" options={{ title: 'Detalle' }} />
        <Stack.Screen
          name="crops/[id]/add-investment"
          options={{ title: 'Registrar inversión' }}
        />
      </Stack>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  spinner: {
    marginTop: spacing.xs,
  },
  loaderText: {
    color: colors.textMuted,
    fontSize: 14,
  },
});
