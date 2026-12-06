import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Alert,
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
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  formatMoney,
  isLegacyPaymentMethod,
  normalizeAmount,
  parseAmount,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  QUICK_CONCEPTS,
  type Movement,
  type MovementStatus,
  type MovementType,
  type PaymentMethod,
} from '../core';
import { useLedger } from '../data/LedgerProvider';
import { colors, radius, spacing } from '../theme';
import ChoiceChips from './ChoiceChips';
import SegmentedControl from './SegmentedControl';

interface Props {
  visible: boolean;
  initial: Movement | null;
  onClose: () => void;
}

const METHOD_OPTIONS = PAYMENT_METHODS.map((method) => ({
  value: method,
  label: PAYMENT_METHOD_LABELS[method],
  emoji: PAYMENT_METHOD_EMOJI[method],
}));

const CONCEPT_OPTIONS = QUICK_CONCEPTS.filter((concept) => concept !== 'Otro').map(
  (concept) => ({ value: concept, label: concept }),
);

export default function MovementFormModal({ visible, initial, onClose }: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Cerrar formulario"
        />
        {visible ? (
          <MovementFormSheet
            key={initial?.id ?? 'new'}
            initial={initial}
            onClose={onClose}
          />
        ) : null}
      </View>
    </Modal>
  );
}

function MovementFormSheet({
  initial,
  onClose,
}: {
  initial: Movement | null;
  onClose: () => void;
}) {
  const { createMovement, updateMovement, deleteMovement } = useLedger();

  const [type, setType] = useState<MovementType>(initial?.type ?? 'sale');
  const [amountText, setAmountText] = useState(
    initial ? String(normalizeAmount(initial.amount)) : '',
  );
  const [concept, setConcept] = useState(initial?.concept ?? '');
  const [method, setMethod] = useState<PaymentMethod>(initial?.paymentMethod ?? 'cash');
  const [status, setStatus] = useState<MovementStatus>(initial?.status ?? 'paid');
  const [customerName, setCustomerName] = useState(initial?.customerName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Si se edita un registro viejo con "Pago Móvil", se muestra como opción
  // legada para no cambiar el método en silencio.
  const methodOptions =
    initial && isLegacyPaymentMethod(initial.paymentMethod)
      ? [
          ...METHOD_OPTIONS,
          {
            value: initial.paymentMethod,
            label: PAYMENT_METHOD_LABELS[initial.paymentMethod],
            emoji: PAYMENT_METHOD_EMOJI[initial.paymentMethod],
          },
        ]
      : METHOD_OPTIONS;

  const parsedAmount = parseAmount(amountText);
  const isPendingSale = type === 'sale' && status === 'pending';

  async function handleSave() {
    const amount = parseAmount(amountText);

    if (!amount) {
      setError('Escribe un monto mayor que cero.');
      return;
    }

    if (!concept.trim()) {
      setError('Escribe un concepto o elige uno rápido.');
      return;
    }

    if (isPendingSale && !customerName.trim()) {
      setError('Un pendiente necesita el nombre del cliente.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const input = {
        type,
        amount,
        concept: concept.trim(),
        paymentMethod: method,
        status: type === 'expense' ? ('paid' as const) : status,
        customerName: isPendingSale ? customerName.trim() : null,
        occurredOn: initial?.occurredOn,
      };

      if (initial) {
        await updateMovement(initial.id, input);
      } else {
        await createMovement(input);
      }

      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'No se pudo guardar el movimiento.',
      );
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!initial) {
      return;
    }

    Alert.alert(
      'Eliminar movimiento',
      'Se borrará esta anotación y sus abonos. Esta acción no se puede deshacer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await deleteMovement(initial.id);
                onClose();
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : 'No se pudo eliminar el movimiento.',
                );
              }
            })();
          },
        },
      ],
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.sheetWrap}
    >
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>
                  {initial ? 'Corregir anotación' : 'Anotación rápida'}
                </Text>
                <Text style={styles.title}>
                  {initial ? 'Editar movimiento' : 'Nuevo movimiento'}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                hitSlop={10}
                style={styles.closeButton}
              >
                <Ionicons name="close" size={22} color={colors.ink} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              <View>
                <Text style={styles.label}>Tipo</Text>
                <SegmentedControl
                  options={[
                    { value: 'sale', label: 'Venta' },
                    { value: 'expense', label: 'Gasto' },
                  ]}
                  value={type}
                  onChange={(next) => {
                    setType(next);
                    setError(null);
                  }}
                />
              </View>

              <View>
                <Text style={styles.label}>Monto</Text>
                <View style={styles.amountBox}>
                  <Text style={styles.currency}>$</Text>
                  <TextInput
                    value={amountText}
                    onChangeText={setAmountText}
                    keyboardType="number-pad"
                    placeholder="50000"
                    placeholderTextColor={colors.faint}
                    style={styles.amountInput}
                    autoFocus={!initial}
                    maxLength={14}
                    accessibilityLabel="Monto del movimiento"
                  />
                  {parsedAmount ? (
                    <Text style={styles.amountPreview}>{formatMoney(parsedAmount)}</Text>
                  ) : null}
                </View>
                <Text style={styles.helper}>
                  Pesos colombianos (COP), sin centavos. Ej. 50000 = $ 50.000.
                </Text>
              </View>

              <View>
                <Text style={styles.label}>Concepto</Text>
                <TextInput
                  value={concept}
                  onChangeText={setConcept}
                  placeholder="Ej. Calzado, balón, transporte…"
                  placeholderTextColor={colors.faint}
                  style={styles.input}
                  maxLength={80}
                  accessibilityLabel="Concepto del movimiento"
                />
                <View style={styles.chips}>
                  <ChoiceChips
                    options={CONCEPT_OPTIONS}
                    value={
                      CONCEPT_OPTIONS.some((option) => option.value === concept)
                        ? concept
                        : null
                    }
                    onChange={setConcept}
                  />
                </View>
              </View>

              <View>
                <Text style={styles.label}>Método de pago</Text>
                <ChoiceChips
                  options={methodOptions}
                  value={method}
                  onChange={setMethod}
                />
              </View>

              {type === 'sale' ? (
                <View>
                  <Text style={styles.label}>Estado</Text>
                  <SegmentedControl
                    options={[
                      { value: 'paid', label: 'Pagado' },
                      { value: 'pending', label: 'Pendiente' },
                    ]}
                    value={status}
                    onChange={(next) => {
                      setStatus(next);
                      setError(null);
                    }}
                  />

                  {isPendingSale ? (
                    <View style={styles.customerBox}>
                      <Text style={styles.label}>Cliente</Text>
                      <TextInput
                        value={customerName}
                        onChangeText={setCustomerName}
                        placeholder="Nombre de quien debe"
                        placeholderTextColor={colors.faint}
                        style={styles.input}
                        maxLength={60}
                        accessibilityLabel="Nombre del cliente"
                      />
                      <Text style={styles.helper}>
                        Queda como fiado/apartado hasta registrar el abono.
                      </Text>
                    </View>
                  ) : initial?.status === 'pending' ? (
                    <Text style={styles.helper}>
                      Al guardar como pagado se cobrará hoy el saldo restante.
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.helper}>
                  Los gastos se descuentan del balance del día en que se anotan.
                </Text>
              )}

              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={colors.danger} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={handleSave}
                disabled={saving}
                style={({ pressed }) => [
                  styles.saveButton,
                  (pressed || saving) && styles.pressed,
                ]}
              >
                <Ionicons
                  name={initial ? 'checkmark' : 'add'}
                  size={20}
                  color={colors.white}
                />
                <Text style={styles.saveText}>
                  {saving
                    ? 'Guardando…'
                    : initial
                      ? 'Guardar cambios'
                      : type === 'sale'
                        ? 'Anotar venta'
                        : 'Anotar gasto'}
                </Text>
              </Pressable>

              {initial ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDelete}
                  style={styles.deleteButton}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={styles.deleteText}>Eliminar movimiento</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  sheetWrap: {
    maxHeight: '93%',
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '100%',
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  title: {
    marginTop: 2,
    fontSize: 24,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.4,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  label: {
    marginBottom: spacing.sm,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.lg,
    minHeight: 72,
  },
  currency: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.inkSoft,
  },
  amountInput: {
    flex: 1,
    fontSize: 34,
    fontWeight: '800',
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  amountPreview: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.faint,
  },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  chips: {
    marginTop: spacing.sm,
  },
  customerBox: {
    marginTop: spacing.lg,
  },
  helper: {
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  saveButton: {
    minHeight: 58,
    borderRadius: radius.lg,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.75,
  },
  saveText: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.white,
  },
  deleteButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.danger,
  },
});
