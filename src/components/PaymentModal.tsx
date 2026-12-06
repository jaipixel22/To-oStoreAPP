import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  formatMoney,
  isLegacyPaymentMethod,
  normalizeAmount,
  parseAmount,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type PaymentMethod,
  type SaleBalance,
} from '../core';
import { useLedger } from '../data/LedgerProvider';
import { colors, radius, spacing } from '../theme';
import ChoiceChips from './ChoiceChips';

interface Props {
  visible: boolean;
  sale: SaleBalance | null;
  mode: 'abono' | 'settle';
  onClose: () => void;
}

const METHOD_OPTIONS = PAYMENT_METHODS.map((method) => ({
  value: method,
  label: PAYMENT_METHOD_LABELS[method],
  emoji: PAYMENT_METHOD_EMOJI[method],
}));

export default function PaymentModal({ visible, sale, mode, onClose }: Props) {
  return (
    <Modal
      visible={visible && sale !== null}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Cerrar registro de abono"
        />
        {visible && sale ? (
          <PaymentSheet
            key={`${sale.movement.id}-${mode}`}
            sale={sale}
            mode={mode}
            onClose={onClose}
          />
        ) : null}
      </View>
    </Modal>
  );
}

function PaymentSheet({
  sale,
  mode,
  onClose,
}: {
  sale: SaleBalance;
  mode: 'abono' | 'settle';
  onClose: () => void;
}) {
  const { registerPayment, settleMovement } = useLedger();

  const [amountText, setAmountText] = useState(String(normalizeAmount(sale.remaining)));
  const [method, setMethod] = useState<PaymentMethod>(sale.movement.paymentMethod);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const methodOptions = isLegacyPaymentMethod(sale.movement.paymentMethod)
    ? [
        ...METHOD_OPTIONS,
        {
          value: sale.movement.paymentMethod,
          label: PAYMENT_METHOD_LABELS[sale.movement.paymentMethod],
          emoji: PAYMENT_METHOD_EMOJI[sale.movement.paymentMethod],
        },
      ]
    : METHOD_OPTIONS;

  const parsedAmount = parseAmount(amountText);
  const previewRemaining = parsedAmount
    ? Math.max(0, normalizeAmount(sale.remaining - parsedAmount))
    : sale.remaining;

  async function handleSubmit() {
    let amount = sale.remaining;

    if (mode === 'abono') {
      const parsed = parseAmount(amountText);
      if (!parsed) {
        setError('Escribe un monto mayor que cero.');
        return;
      }
      if (parsed > sale.remaining) {
        setError(`El saldo es de ${formatMoney(sale.remaining)}.`);
        return;
      }
      amount = parsed;
    }

    setSaving(true);
    setError(null);

    try {
      if (mode === 'settle') {
        await settleMovement(sale.movement.id, method);
      } else {
        await registerPayment(sale.movement.id, {
          amount,
          paymentMethod: method,
        });
      }
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'No se pudo registrar el pago.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.sheetWrap}
    >
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.eyebrow}>
                  {mode === 'settle' ? 'Cobrar saldo' : 'Abono parcial'}
                </Text>
                <Text style={styles.title} numberOfLines={1}>
                  {sale.movement.customerName ?? 'Cliente'}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {sale.movement.concept} · debe {formatMoney(sale.remaining)}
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
              contentContainerStyle={styles.content}
            >
              {mode === 'abono' ? (
                <View>
                  <Text style={styles.label}>Monto del abono</Text>
                  <View style={styles.amountBox}>
                    <Text style={styles.currency}>$</Text>
                    <TextInput
                      value={amountText}
                      onChangeText={setAmountText}
                      keyboardType="number-pad"
                      placeholder="50000"
                      placeholderTextColor={colors.faint}
                      style={styles.amountInput}
                      autoFocus
                      maxLength={14}
                      accessibilityLabel="Monto del abono"
                    />
                  </View>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>Quedaría debiendo</Text>
                    <Text style={styles.previewValue}>
                      {formatMoney(previewRemaining)}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.settleBox}>
                  <Text style={styles.settleLabel}>Total a cobrar</Text>
                  <Text style={styles.settleAmount}>{formatMoney(sale.remaining)}</Text>
                  <Text style={styles.settleHint}>
                    Se registrará hoy en tu libreta con el método que elijas.
                  </Text>
                </View>
              )}

              <View>
                <Text style={styles.label}>Método de pago</Text>
                <ChoiceChips options={methodOptions} value={method} onChange={setMethod} />
              </View>

              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={colors.danger} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={handleSubmit}
                disabled={saving}
                style={({ pressed }) => [
                  styles.submitButton,
                  (pressed || saving) && styles.pressed,
                ]}
              >
                <Ionicons name="checkmark-circle" size={20} color={colors.white} />
                <Text style={styles.submitText}>
                  {saving
                    ? 'Registrando…'
                    : mode === 'settle'
                      ? 'Marcar como pagado'
                      : 'Registrar abono'}
                </Text>
              </Pressable>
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
    maxHeight: '88%',
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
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
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerText: {
    flex: 1,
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
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.muted,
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
    minHeight: 68,
  },
  currency: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.inkSoft,
  },
  amountInput: {
    flex: 1,
    fontSize: 30,
    fontWeight: '800',
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  previewRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  previewValue: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
  },
  settleBox: {
    backgroundColor: colors.successSoft,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  settleLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.success,
  },
  settleAmount: {
    marginTop: 2,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: colors.success,
  },
  settleHint: {
    marginTop: spacing.xs,
    fontSize: 11,
    lineHeight: 16,
    color: colors.success,
    opacity: 0.85,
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
  submitButton: {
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
  submitText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.white,
  },
});
