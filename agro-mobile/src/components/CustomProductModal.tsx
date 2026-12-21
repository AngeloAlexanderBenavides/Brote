import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  createCustomProductWithVariant,
  type ProductRow,
  type ProductVariantRow,
} from '../db/repositories';
import { normalizeDecimalInput, type UnitType } from '../lib/cuadre';
import { ResponsiveFrame, useResponsive } from '../theme/responsive';
import { colors, fonts, radii, shadows, spacing } from '../theme/tokens';

const CATEGORIES = [
  { key: 'herbicida', label: 'Herbicida' },
  { key: 'fungicida', label: 'Fungicida' },
  { key: 'insecticida', label: 'Insecticida' },
  { key: 'fertilizante', label: 'Foliar / Bioestim.' },
  { key: 'coadyuvante', label: 'Fijador / Cera' },
  { key: 'nematicida', label: 'Nematicida' },
  { key: 'biologico', label: 'Biológico' },
  { key: 'metalosato', label: 'Metalosato' },
  { key: 'plantula', label: 'Plántula' },
  { key: 'otro', label: 'Otro' },
] as const;

interface CustomProductModalProps {
  visible: boolean;
  userId: string;
  initialName?: string;
  onClose: () => void;
  onCreated: (product: ProductRow, variant: ProductVariantRow) => void;
}

export function CustomProductModal({
  visible,
  userId,
  initialName = '',
  onClose,
  onCreated,
}: CustomProductModalProps) {
  const { modalBottomSafe } = useResponsive();
  const [name, setName] = useState(initialName);
  const [activeIngredient, setActiveIngredient] = useState('');
  const [category, setCategory] = useState<string>('otro');
  const [unitType, setUnitType] = useState<UnitType>('ml');
  const [sizeValue, setSizeValue] = useState('1000');
  const [referencePrice, setReferencePrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setError(null);
    }
  }, [visible, initialName]);

  const resetAndClose = () => {
    setError(null);
    onClose();
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError('Ingresa el nombre del producto');
      return;
    }

    const normalizedSize = normalizeDecimalInput(sizeValue);
    const normalizedPrice = normalizeDecimalInput(referencePrice);

    if (!normalizedSize || Number.isNaN(Number(normalizedSize)) || Number(normalizedSize) <= 0) {
      setError('El tamaño de presentación debe ser mayor a 0');
      return;
    }
    if (normalizedPrice && (Number.isNaN(Number(normalizedPrice)) || Number(normalizedPrice) < 0)) {
      setError('El precio de referencia no es válido');
      return;
    }

    try {
      const labelPrefix = unitType === 'ml' ? 'Envase' : unitType === 'g' ? 'Funda' : 'Unidad';
      const created = createCustomProductWithVariant(userId, {
        name,
        category,
        unitType,
        activeIngredient: activeIngredient.trim() || null,
        variantLabel: `${labelPrefix} ${normalizedSize} ${unitType}`,
        sizeValue: normalizedSize,
        referencePrice: normalizedPrice || null,
      });

      setName('');
      setActiveIngredient('');
      setCategory('otro');
      setUnitType('ml');
      setSizeValue('1000');
      setReferencePrice('');
      setError(null);
      onCreated(created.product, created.variant);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el producto');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={resetAndClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={resetAndClose} />
        <View style={[styles.sheet, { paddingBottom: modalBottomSafe + spacing.sm }]}>
          <View style={styles.grabHandle} />
          <ResponsiveFrame style={styles.sheetInner}>
            <View style={styles.header}>
              <Text style={styles.title}>Nuevo producto</Text>
              <Pressable onPress={resetAndClose} style={styles.closeBtn} accessibilityLabel="Cerrar">
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Nombre del producto *</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej. Abono foliar especial"
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>Ingrediente activo (opcional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej. Azoxistrobina 250 g/L"
                placeholderTextColor={colors.textMuted}
                value={activeIngredient}
                onChangeText={setActiveIngredient}
              />

              <Text style={styles.label}>Tipo de medida</Text>
              <View style={styles.unitRow}>
                {(
                  [
                    { key: 'ml', label: 'Líquido · ml' },
                    { key: 'g', label: 'Polvo · g' },
                    { key: 'u', label: 'Unidad · u' },
                  ] as const
                ).map((u) => (
                  <Pressable
                    key={u.key}
                    style={[styles.unitOption, unitType === u.key && styles.unitOptionActive]}
                    onPress={() => {
                      setUnitType(u.key);
                      if (u.key === 'u') setSizeValue('1');
                    }}
                  >
                    <Text
                      style={[
                        styles.unitOptionText,
                        unitType === u.key && styles.unitOptionTextActive,
                      ]}
                    >
                      {u.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Categoría</Text>
              <View style={styles.chipsWrap}>
                {CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat.key}
                    style={[styles.chip, category === cat.key && styles.chipActive]}
                    onPress={() => setCategory(cat.key)}
                  >
                    <Text style={[styles.chipText, category === cat.key && styles.chipTextActive]}>
                      {cat.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.rowInputs}>
                <View style={styles.half}>
                  <Text style={styles.label}>Tamaño ({unitType})</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    placeholder="1000"
                    placeholderTextColor={colors.textMuted}
                    value={sizeValue}
                    onChangeText={setSizeValue}
                  />
                </View>
                <View style={styles.half}>
                  <Text style={styles.label}>Precio ref. ($)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    placeholder="Opcional"
                    placeholderTextColor={colors.textMuted}
                    value={referencePrice}
                    onChangeText={setReferencePrice}
                  />
                </View>
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable style={[styles.saveButton, shadows.floating]} onPress={handleSave}>
                <Ionicons name="checkmark" size={18} color={colors.surface} />
                <Text style={styles.saveButtonText}>Guardar y usar producto</Text>
              </Pressable>
            </ScrollView>
          </ResponsiveFrame>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(17, 21, 19, 0.45)',
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: '90%',
    paddingTop: spacing.sm,
  },
  grabHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.xs,
  },
  sheetInner: { maxHeight: '100%' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: spacing.lg, gap: spacing.md },
  label: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.textSecondary, marginBottom: -4 },
  input: {
    fontFamily: fonts.sans,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  unitRow: { flexDirection: 'row', gap: spacing.xs },
  unitOption: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitOptionActive: { backgroundColor: colors.text, borderColor: colors.text },
  unitOptionText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  unitOptionTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  chipTextActive: { fontFamily: fonts.sansBold, color: colors.surface },
  rowInputs: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, gap: spacing.xs },
  error: { fontFamily: fonts.sansMedium, color: colors.danger, fontSize: 13 },
  saveButton: {
    minHeight: 54,
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  saveButtonText: { fontFamily: fonts.sansBold, color: colors.surface, fontSize: 15 },
});
