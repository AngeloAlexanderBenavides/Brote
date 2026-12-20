import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getPwaInstallState,
  subscribePwaInstall,
  triggerNativePwaInstall,
  type PwaInstallState,
} from '../lib/pwaInstall';
import { colors, fonts, radii, spacing } from '../theme/tokens';

/**
 * Banner discreto de instalación 1-toque.
 * Solo aparece en Web cuando Chrome/Edge tiene listo el diálogo nativo de WebAPK.
 */
export function InstallAppBanner() {
  const [pwaState, setPwaState] = useState<PwaInstallState>(() => getPwaInstallState());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const sync = () => setPwaState(getPwaInstallState());
    sync();
    return subscribePwaInstall(sync);
  }, []);

  if (dismissed || !pwaState.isWeb || pwaState.isInstalled || !pwaState.canPromptNative) {
    return null;
  }

  return (
    <View style={styles.banner}>
      <View style={styles.iconBox}>
        <Ionicons name="download-outline" size={18} color={colors.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>Instalar Brote</Text>
        <Text style={styles.sub}>Ábrela en pantalla completa y sin señal.</Text>
      </View>
      <Pressable
        style={styles.installBtn}
        onPress={() => void triggerNativePwaInstall()}
        hitSlop={6}
      >
        <Text style={styles.installBtnText}>Instalar</Text>
      </Pressable>
      <Pressable
        onPress={() => setDismissed(true)}
        hitSlop={10}
        accessibilityLabel="Cerrar aviso"
      >
        <Ionicons name="close" size={17} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#EBF2EC',
    borderWidth: 1,
    borderColor: '#CFE0D2',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.primary },
  sub: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSecondary },
  installBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexShrink: 0,
  },
  installBtnText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.surface },
});
