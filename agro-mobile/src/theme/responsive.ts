import React from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isCompact: boolean;
  isWide: boolean;
  horizontalPadding: number;
  bottomSafe: number;
  topSafe: number;
  contentMaxWidth: number;
}

export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 375;
  const isWide = width >= 600;

  return {
    width,
    height,
    isCompact,
    isWide,
    horizontalPadding: isCompact ? 16 : 20,
    bottomSafe: Math.max(insets.bottom, 12),
    topSafe: insets.top,
    contentMaxWidth: 520,
  };
}

interface ResponsiveFrameProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Envuelve las pantallas para ocupar todo el ancho en teléfonos
 * y centrarse con proporción de app móvil en tablets o desktop web.
 */
export function ResponsiveFrame({ children, style }: ResponsiveFrameProps) {
  return React.createElement(View, { style: [styles.frame, style] }, children);
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
});
