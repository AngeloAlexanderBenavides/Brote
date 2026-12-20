import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import { openInOpenStreetMap } from '../lib/location';
import { colors, fonts, radii, shadows } from '../theme/tokens';

interface MiniMapCardProps {
  latitude?: string | null;
  longitude?: string | null;
  width?: number;
  height?: number;
  fullWidth?: boolean;
  locating?: boolean;
  onPressMap?: () => void;
  onRequestGps?: () => void;
}

const TILE_SIZE = 256;
const ZOOM = 15;

function parseCoords(lat?: string | null, lng?: string | null): { lat: number; lng: number } | null {
  if (!lat || !lng) return null;
  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return null;
  if (Math.abs(latN) > 90 || Math.abs(lngN) > 180) return null;
  return { lat: latN, lng: lngN };
}

function getTilePosition(lat: number, lng: number) {
  const n = Math.pow(2, ZOOM);
  const xExact = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yExact = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tx = Math.floor(xExact);
  const ty = Math.floor(yExact);
  const fracX = xExact - tx;
  const fracY = yExact - ty;

  // Build 2x2 grid covering the center point cleanly in every quadrant
  const startX = fracX < 0.5 ? tx - 1 : tx;
  const startY = fracY < 0.5 ? ty - 1 : ty;
  const offsetX = (xExact - startX) * TILE_SIZE;
  const offsetY = (yExact - startY) * TILE_SIZE;

  const tiles = [
    { key: 'tl', x: startX, y: startY, left: 0, top: 0 },
    { key: 'tr', x: startX + 1, y: startY, left: TILE_SIZE, top: 0 },
    { key: 'bl', x: startX, y: startY + 1, left: 0, top: TILE_SIZE },
    { key: 'br', x: startX + 1, y: startY + 1, left: TILE_SIZE, top: TILE_SIZE },
  ];

  return { tiles, offsetX, offsetY };
}

/**
 * Fondo topográfico editorial: se muestra cuando no hay GPS o si no hay señal para los tiles.
 */
function TopoBackdrop() {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 180 140"
      preserveAspectRatio="xMidYMid slice"
      style={StyleSheet.absoluteFill}
    >
      <Path d="M-20 42C30 22 68 58 118 36C150 22 176 34 205 26" stroke="#D5CFC1" strokeWidth="1.2" fill="none" />
      <Path d="M-20 68C24 48 64 82 114 60C148 44 176 58 205 48" stroke="#D5CFC1" strokeWidth="1.2" fill="none" />
      <Path d="M-20 96C26 76 70 110 124 88C156 76 178 86 205 78" stroke="#CFC9B9" strokeWidth="1.2" fill="none" />
      <Path d="M-20 124C34 108 78 134 134 114C162 104 182 114 205 106" stroke="#CFC9B9" strokeWidth="1.1" fill="none" />
      <Circle cx="132" cy="36" r="18" stroke="#D8D3C8" strokeWidth="1" fill="none" />
      <Circle cx="48" cy="108" r="24" stroke="#D8D3C8" strokeWidth="1" fill="none" />
    </Svg>
  );
}

/**
 * Mini-mapa compacto incrustado para las siembras de Brote.
 * - Con coordenadas: muestra tiles CartoDB Voyager centrados + pin Brote + acceso a OpenStreetMap.
 * - Sin coordenadas: muestra tarjeta topográfica sutil que solicita GPS al tocar.
 */
export function MiniMapCard({
  latitude,
  longitude,
  width = 128,
  height = 114,
  fullWidth = false,
  locating = false,
  onPressMap,
  onRequestGps,
}: MiniMapCardProps) {
  const coords = useMemo(() => parseCoords(latitude, longitude), [latitude, longitude]);
  const [measuredWidth, setMeasuredWidth] = useState(width);
  const [tileFailed, setTileFailed] = useState(false);

  const boxWidth = fullWidth ? measuredWidth : width;

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    if (nextW > 0 && nextW !== measuredWidth) {
      setMeasuredWidth(nextW);
    }
  };

  const tileData = useMemo(() => {
    if (!coords) return null;
    return getTilePosition(coords.lat, coords.lng);
  }, [coords]);

  const handleMapPress = () => {
    if (onPressMap) {
      onPressMap();
      return;
    }
    if (latitude && longitude) {
      void openInOpenStreetMap(latitude, longitude);
    }
  };

  if (!coords) {
    return (
      <Pressable
        onLayout={fullWidth ? handleLayout : undefined}
        onPress={onRequestGps}
        disabled={locating || !onRequestGps}
        style={[
          styles.emptyCard,
          shadows.card,
          { height },
          fullWidth ? styles.fullWidth : { width },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Ubicar siembra con GPS"
      >
        <TopoBackdrop />
        <View style={styles.emptyOverlay}>
          <View style={styles.emptyIconCircle}>
            {locating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="location-outline" size={18} color={colors.primary} />
            )}
          </View>
          <Text style={styles.emptyLabel}>{locating ? 'Ubicando…' : 'Ubicar GPS'}</Text>
        </View>
      </Pressable>
    );
  }

  const gridLeft = tileData ? boxWidth / 2 - tileData.offsetX : 0;
  const gridTop = tileData ? height / 2 - tileData.offsetY : 0;

  return (
    <Pressable
      onLayout={fullWidth ? handleLayout : undefined}
      onPress={handleMapPress}
      style={[
        styles.mapCard,
        shadows.card,
        { height },
        fullWidth ? styles.fullWidth : { width },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Abrir ubicación en el mapa"
    >
      <TopoBackdrop />

      {tileData && !tileFailed ? (
        <View
          pointerEvents="none"
          style={[
            styles.tileGrid,
            {
              left: gridLeft,
              top: gridTop,
            },
          ]}
        >
          {tileData.tiles.map((t) => (
            <Image
              key={t.key}
              source={{
                uri: `https://a.basemaps.cartocdn.com/rastertiles/voyager/${ZOOM}/${t.x}/${t.y}@2x.png`,
              }}
              style={[styles.tile, { left: t.left, top: t.top }]}
              onError={() => setTileFailed(true)}
            />
          ))}
        </View>
      ) : (
        <View style={styles.offlineCoordsPill}>
          <Text style={styles.offlineCoordsText}>
            {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}
          </Text>
        </View>
      )}

      {/* Subtle warm tint so map harmonizes with Botánica & Tinta */}
      <View pointerEvents="none" style={styles.warmTint} />

      {/* Centered Brote pin */}
      <View pointerEvents="none" style={styles.pinWrap}>
        <View style={styles.pinHalo}>
          <View style={styles.pinDot} />
        </View>
      </View>

      {/* Tiny action pill */}
      <View pointerEvents="none" style={styles.badge}>
        <Text style={styles.badgeText}>Mapa</Text>
        <Ionicons name="open-outline" size={10} color={colors.text} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fullWidth: {
    width: '100%',
  },
  mapCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
    position: 'relative',
  },
  tileGrid: {
    position: 'absolute',
    width: TILE_SIZE * 2,
    height: TILE_SIZE * 2,
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  warmTint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(243, 241, 235, 0.14)',
  },
  pinWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinHalo: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(31, 58, 43, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  badge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(216, 211, 200, 0.8)',
  },
  badgeText: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    color: colors.text,
  },
  offlineCoordsPill: {
    position: 'absolute',
    left: 6,
    top: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  offlineCoordsText: {
    fontFamily: fonts.mono,
    fontSize: 9,
    color: colors.textSecondary,
  },
  emptyCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#EAE6DC',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  emptyOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  emptyIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    color: colors.primary,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
});
