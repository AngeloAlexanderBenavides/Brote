import React, { useMemo, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { MiniMapCard } from '../../src/components/MiniMapCard';
import { createCrop } from '../../src/db/repositories';
import { normalizeDecimalInput } from '../../src/lib/cuadre';
import { captureCurrentLocation, getGpsAvailability } from '../../src/lib/location';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { ResponsiveFrame, useResponsive } from '../../src/theme/responsive';
import {
  PROJECT_TYPE_META,
  colors,
  fonts,
  radii,
  shadows,
  spacing,
  type ProjectTypeKey,
} from '../../src/theme/tokens';

const PROJECT_ORDER: ProjectTypeKey[] = ['siembra', 'lote', 'invernadero', 'proyecto', 'otro'];
const QUICK_CROPS = ['Papa', 'Arroz', 'Maíz', 'Banano', 'Tomate', 'Flores'];

export default function NewCropScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const refreshPendingCount = useAuthStore((s) => s.refreshPendingCount);
  const { horizontalPadding, topSafe, bottomSafe } = useResponsive();

  const gpsAvailability = useMemo(() => getGpsAvailability(), []);

  const [projectType, setProjectType] = useState<ProjectTypeKey>('siembra');
  const [name, setName] = useState('');
  const [cropType, setCropType] = useState('');
  const [showOptional, setShowOptional] = useState(false);
  const [location, setLocation] = useState('');
  const [latitude, setLatitude] = useState<string | null>(null);
  const [longitude, setLongitude] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [areaValue, setAreaValue] = useState('');
  const [areaUnit, setAreaUnit] = useState<'ha' | 'm2'>('ha');
  const [error, setError] = useState<string | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  const handleCaptureGps = async () => {
    setLocating(true);
    setGpsFeedback(null);
    setError(null);
    try {
      const captured = await captureCurrentLocation();
      setLatitude(captured.latitude);
      setLongitude(captured.longitude);
      if (captured.label && !location.trim()) {
        setLocation(captured.label);
      }
      setGpsFeedback('Ubicación guardada correctamente.');
    } catch (err) {
      setGpsFeedback(err instanceof Error ? err.message : 'No se pudo obtener el GPS.');
    } finally {
      setLocating(false);
    }
  };

  const handleCreate = () => {
    if (!user) return;
    if (!name.trim()) {
      setError('Dale un nombre para identificarla (ej. Quito Norte).');
      return;
    }

    const normalizedArea = normalizeDecimalInput(areaValue);
    if (normalizedArea && (Number.isNaN(Number(normalizedArea)) || Number(normalizedArea) <= 0)) {
      setShowOptional(true);
      setError('El área debe ser un número mayor a 0.');
      return;
    }

    try {
      const created = createCrop(user.id, {
        name: name.trim(),
        projectType,
        location: location.trim(),
        latitude,
        longitude,
        cropType: cropType.trim(),
        areaValue: normalizedArea || null,
        areaUnit,
      });
      refreshPendingCount();
      router.replace(`/crops/${created.id}?created=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el registro.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.topBar,
          { paddingTop: topSafe + spacing.sm, paddingHorizontal: horizontalPadding },
        ]}
      >
        <ResponsiveFrame style={styles.topBarInner}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backBtn}
            hitSlop={8}
            accessibilityLabel="Volver"
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.topBarText}>
            <Text style={styles.topTitle}>Nueva siembra</Text>
          </View>
          <View style={styles.spacer} />
        </ResponsiveFrame>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: horizontalPadding, paddingBottom: 120 + bottomSafe },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <ResponsiveFrame style={styles.frame}>
          <View style={[styles.card, shadows.card]}>
            <Text style={styles.stepLabel}>01 · ¿Qué estás registrando?</Text>
            <View style={styles.typeGrid}>
              {PROJECT_ORDER.map((key) => {
                const meta = PROJECT_TYPE_META[key];
                const active = projectType === key;
                return (
                  <Pressable
                    key={key}
                    style={[
                      styles.typeCard,
                      active && { borderColor: colors.text, backgroundColor: colors.surfaceMuted },
                    ]}
                    onPress={() => setProjectType(key)}
                  >
                    <Ionicons
                      name={meta.icon}
                      size={16}
                      color={active ? colors.text : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.typeLabel,
                        active && { color: colors.text, fontFamily: fonts.sansBold },
                      ]}
                      numberOfLines={1}
                    >
                      {meta.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.card, shadows.card]}>
            <Text style={styles.stepLabel}>02 · Nombre y cultivo</Text>
            <TextInput
              style={styles.bigInput}
              placeholder="Ej. Quito Norte"
              placeholderTextColor={colors.textMuted}
              value={name}
              onChangeText={(v) => {
                setName(v);
                if (error) setError(null);
              }}
              returnKeyType="done"
            />

            <Text style={styles.fieldLabel}>Cultivo (opcional)</Text>
            <View style={styles.chipsWrap}>
              {QUICK_CROPS.map((item) => {
                const selected = cropType.trim().toLowerCase() === item.toLowerCase();
                return (
                  <Pressable
                    key={item}
                    style={[styles.chip, selected && styles.chipActive]}
                    onPress={() => setCropType(selected ? '' : item)}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              placeholder="O escribe otro cultivo (ej. Brócoli, Cacao)"
              placeholderTextColor={colors.textMuted}
              value={cropType}
              onChangeText={setCropType}
            />
          </View>

          <View style={[styles.card, shadows.card]}>
            <Pressable
              style={styles.collapseHeader}
              onPress={() => setShowOptional((prev) => !prev)}
            >
              <View style={styles.collapseLeft}>
                <View style={styles.collapseIcon}>
                  <Ionicons name="location-outline" size={18} color={colors.primary} />
                </View>
                <View style={styles.collapseText}>
                  <Text style={styles.collapseTitle}>Ubicación y área</Text>
                  <Text style={styles.collapseSub}>
                    {location.trim() || latitude || areaValue.trim()
                      ? [
                          location.trim(),
                          latitude ? 'GPS listo' : null,
                          areaValue.trim() ? `${areaValue} ${areaUnit}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : 'Opcional · sector, GPS o superficie'}
                  </Text>
                </View>
              </View>
              <Ionicons
                name={showOptional ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            {showOptional ? (
              <View style={styles.optionalBody}>
                <Text style={styles.fieldLabel}>Sector o referencia</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej. Sector Norte, Lote 2"
                  placeholderTextColor={colors.textMuted}
                  value={location}
                  onChangeText={setLocation}
                />

                {gpsAvailability.supported ? (
                  <Pressable
                    style={styles.gpsBtn}
                    onPress={handleCaptureGps}
                    disabled={locating}
                  >
                    {locating ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons
                        name={latitude ? 'checkmark-circle' : 'locate-outline'}
                        size={18}
                        color={colors.primary}
                      />
                    )}
                    <Text style={styles.gpsBtnText}>
                      {latitude
                        ? `GPS guardado (${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)})`
                        : 'Detectar ubicación con GPS'}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.infoNote}>
                    <Ionicons name="information-circle-outline" size={18} color={colors.info} />
                    <Text style={styles.infoNoteText}>{gpsAvailability.reason}</Text>
                  </View>
                )}

                {gpsFeedback && !latitude ? (
                  <Text style={styles.gpsHint}>{gpsFeedback}</Text>
                ) : null}

                {latitude && longitude ? (
                  <MiniMapCard latitude={latitude} longitude={longitude} fullWidth height={136} />
                ) : null}

                <Text style={styles.fieldLabel}>Superficie (opcional)</Text>
                <View style={styles.areaRow}>
                  <TextInput
                    style={[styles.input, styles.areaInput]}
                    keyboardType="decimal-pad"
                    placeholder="Ej. 2.5"
                    placeholderTextColor={colors.textMuted}
                    value={areaValue}
                    onChangeText={setAreaValue}
                  />
                  <View style={styles.areaUnits}>
                    {(['ha', 'm2'] as const).map((unit) => (
                      <Pressable
                        key={unit}
                        style={[styles.unitPill, areaUnit === unit && styles.unitPillActive]}
                        onPress={() => setAreaUnit(unit)}
                      >
                        <Text
                          style={[
                            styles.unitPillText,
                            areaUnit === unit && styles.unitPillTextActive,
                          ]}
                        >
                          {unit === 'ha' ? 'ha' : 'm²'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ResponsiveFrame>
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { paddingHorizontal: horizontalPadding, paddingBottom: bottomSafe + spacing.sm },
        ]}
      >
        <ResponsiveFrame>
          <Pressable style={[styles.primaryBtn, shadows.floating]} onPress={handleCreate}>
            <Text style={styles.primaryBtnText}>Crear y abrir</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.surface} />
          </Pressable>
        </ResponsiveFrame>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  topBar: {
    backgroundColor: colors.surface,
    paddingBottom: spacing.sm,
  },
  topBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarText: { flex: 1, alignItems: 'center' },
  topTitle: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  spacer: { width: 42 },
  scrollContent: { paddingTop: spacing.sm },
  frame: { gap: spacing.md },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  stepLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  bigInput: {
    fontFamily: fonts.serif,
    minHeight: 56,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    fontSize: 24,
    color: colors.text,
  },
  fieldLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  chipText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  chipTextActive: {
    fontFamily: fonts.sansBold,
    color: colors.surface,
  },
  input: {
    fontFamily: fonts.sans,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 15,
    color: colors.text,
  },
  collapseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 44,
  },
  collapseLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  collapseIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapseText: { flex: 1, gap: 2 },
  collapseTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  collapseSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  optionalBody: {
    gap: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  gpsBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
  },
  gpsBtnText: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    color: colors.primary,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.infoBg,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  infoNoteText: {
    fontFamily: fonts.sansMedium,
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.info,
  },
  gpsHint: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.warning,
  },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  areaInput: { flex: 1 },
  areaUnits: { flexDirection: 'row', gap: 6 },
  unitPill: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  unitPillActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  unitPillText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.textSecondary },
  unitPillTextActive: { color: colors.surface },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerBg,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorText: { fontFamily: fonts.sansMedium, flex: 1, color: colors.danger, fontSize: 13 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  primaryBtn: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  primaryBtnText: {
    fontFamily: fonts.sansBold,
    color: colors.surface,
    fontSize: 15,
  },
});
