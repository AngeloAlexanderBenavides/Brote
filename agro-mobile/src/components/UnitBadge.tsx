import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { UnitType } from '../lib/cuadre';
import { colors, fonts, radii } from '../theme/tokens';

interface UnitBadgeProps {
  unitType: UnitType;
}

export function UnitBadge({ unitType }: UnitBadgeProps) {
  const isLiquid = unitType === 'ml';
  const isUnit = unitType === 'u';
  return (
    <View style={[styles.badge, isLiquid ? styles.mlBg : isUnit ? styles.uBg : styles.gBg]}>
      <Text style={[styles.text, isLiquid ? styles.mlText : isUnit ? styles.uText : styles.gText]}>
        {isLiquid ? 'Líquido · ml' : isUnit ? 'Unidad · u' : 'Polvo · g'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  mlBg: { backgroundColor: colors.mlBg },
  gBg: { backgroundColor: colors.gBg },
  uBg: { backgroundColor: colors.uBg },
  text: { fontFamily: fonts.sansBold, fontSize: 11 },
  mlText: { color: colors.mlText },
  gText: { color: colors.gText },
  uText: { color: colors.uText },
});
