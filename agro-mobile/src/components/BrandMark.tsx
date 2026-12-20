import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts } from '../theme/tokens';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  inverted?: boolean;
  wordmarkStyle?: 'serif' | 'caps';
}

const SIZES = {
  sm: { icon: 24, font: 22, capsFont: 12, gap: 8 },
  md: { icon: 34, font: 28, capsFont: 13, gap: 10 },
  lg: { icon: 48, font: 40, capsFont: 14, gap: 12 },
} as const;

/**
 * Isotipo 01 de Brote — Monograma orgánico "B" + hoja brotando y surco.
 * Diseñado como vector limpio para máxima nitidez en cualquier pantalla.
 */
export function BrandMark({
  size = 'md',
  showWordmark = true,
  inverted = false,
  wordmarkStyle = 'serif',
}: BrandMarkProps) {
  const s = SIZES[size];
  const ink = inverted ? colors.surface : colors.text;
  const leaf = inverted ? '#8FA990' : colors.primary;

  return (
    <View style={[styles.row, { gap: s.gap }]}>
      <Svg width={s.icon} height={s.icon} viewBox="0 0 64 64" fill="none">
        {/* Small upper-left seed leaf */}
        <Path
          d="M11 8C20 8 27 14 27 23C18 23 11 17 11 8Z"
          fill={ink}
        />
        {/* Lower-left furrow lobe */}
        <Path
          d="M11 26C19 26 26.5 32.5 26.5 41.5V56C17.5 55.5 11 48 11 38V26Z"
          fill={ink}
        />
        {/* Central sprouting pine leaf & stem */}
        <Path
          d="M30 56V32C30 18.5 39 8 53 8C53 21.5 45.5 31 35 35.5V56H30Z"
          fill={leaf}
        />
        {/* Lower-right B bowl lobe */}
        <Path
          d="M39 56V43C39 36.5 43.5 31.5 49.5 30C53.5 33.5 56 38.5 56 44C56 50.8 50.5 56 43.5 56H39Z"
          fill={ink}
        />
      </Svg>

      {showWordmark ? (
        wordmarkStyle === 'caps' ? (
          <Text
            style={[
              styles.capsWordmark,
              {
                fontSize: s.capsFont,
                color: inverted ? colors.surface : colors.textMuted,
              },
            ]}
          >
            BROTE
          </Text>
        ) : (
          <Text
            style={[
              styles.serifWordmark,
              {
                fontSize: s.font,
                color: inverted ? colors.surface : colors.text,
              },
            ]}
          >
            Brote
          </Text>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serifWordmark: {
    fontFamily: fonts.serif,
    letterSpacing: -0.4,
    lineHeight: 42,
  },
  capsWordmark: {
    fontFamily: fonts.sansBold,
    letterSpacing: 2.2,
  },
});
