import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addDays,
  buildSummaryText,
  formatMoney,
  formatRangeLabel,
  isDateKey,
  isLegacyPaymentMethod,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  summarizeRange,
  todayKey,
  weekRange,
  type DateRange,
} from '../../core';
import { ErrorBanner, LoadingBlock } from '../../components/Feedback';
import { useLedger } from '../../data/LedgerProvider';
import { exportBackup, importBackup, pickBackupFile } from '../../services/backup';
import { colors, radius, shadow, spacing } from '../../theme';

type Mode = 'week' | 'custom';
type BusyAction = 'export' | 'import' | null;

export default function WeeklySummaryScreen() {
  const db = useSQLiteContext();
  const { movements, payments, loading, error, refresh } = useLedger();

  const [anchor, setAnchor] = useState(todayKey());
  const [mode, setMode] = useState<Mode>('week');
  const currentWeek = weekRange(todayKey());
  const [customStart, setCustomStart] = useState(currentWeek.start);
  const [customEnd, setCustomEnd] = useState(currentWeek.end);
  const [appliedRange, setAppliedRange] = useState<DateRange>(currentWeek);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyAction>(null);

  useFocusEffect(
    useCallback(() => {
      setAnchor(todayKey());
    }, []),
  );

  const range = mode === 'week' ? weekRange(anchor) : appliedRange;
  const summary = useMemo(
    () => summarizeRange(movements, payments, range),
    [movements, payments, range],
  );

  const isCurrentWeek =
    mode === 'week' &&
    range.start === currentWeek.start &&
    range.end === currentWeek.end;

  function shiftWeek(weeks: number) {
    setAnchor((current) => addDays(current, weeks * 7));
  }

  function applyCustomRange() {
    if (!isDateKey(customStart) || !isDateKey(customEnd)) {
      setRangeError('Usa el formato AAAA-MM-DD. Ejemplo: 2026-12-01.');
      return;
    }

    if (customStart > customEnd) {
      setRangeError('La fecha "desde" no puede ser posterior a "hasta".');
      return;
    }

    setRangeError(null);
    setAppliedRange({ start: customStart, end: customEnd });
    setMode('custom');
  }

  async function handleShare() {
    try {
      await Share.share({
        title: 'Cuadre ToñoStore (COP)',
        message: buildSummaryText(summary),
      });
    } catch {
      Alert.alert('No se pudo compartir', 'Intenta de nuevo desde el teléfono.');
    }
  }

  async function handleExport() {
    setBusy('export');
    try {
      const result = await exportBackup(db);
      Alert.alert(
        'Respaldo listo',
        result.shared
          ? `Se preparó el archivo con ${result.movements} movimientos y ${result.payments} abonos. Elige dónde guardarlo o envíalo.`
          : `Copia guardada en:\n${result.uri}`,
      );
    } catch (cause) {
      Alert.alert(
        'No se pudo exportar',
        cause instanceof Error ? cause.message : 'Ocurrió un error inesperado.',
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleImport() {
    setBusy('import');

    let picked: Awaited<ReturnType<typeof pickBackupFile>> = null;

    try {
      picked = await pickBackupFile();
    } catch (cause) {
      Alert.alert(
        'Respaldo inválido',
        cause instanceof Error ? cause.message : 'No se pudo leer el archivo.',
      );
      setBusy(null);
      return;
    }

    setBusy(null);

    if (!picked) {
      return;
    }

    Alert.alert(
      'Reemplazar datos locales',
      `Se importarán ${picked.payload.movements.length} movimientos y ${picked.payload.payments.length} abonos. Las anotaciones actuales se borrarán.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Importar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy('import');
              try {
                await importBackup(db, picked.payload);
                await refresh();
                Alert.alert('Respaldo importado', 'La libreta quedó actualizada.');
              } catch (cause) {
                Alert.alert(
                  'No se pudo importar',
                  cause instanceof Error
                    ? cause.message
                    : 'Ocurrió un error inesperado.',
                );
              } finally {
                setBusy(null);
              }
            })();
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <LoadingBlock label="Calculando el cuadre…" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Cierre semanal · COP</Text>
          <Text style={styles.title}>Cuadre</Text>
          <Text style={styles.subtitle}>
            Ventas, gastos y abonos en pesos colombianos (COP), sin calculadora.
          </Text>
        </View>

        {error ? (
          <View style={styles.mt}>
            <ErrorBanner message={error} onRetry={() => void refresh()} />
          </View>
        ) : null}

        <View style={styles.backupCard}>
          <View style={styles.backupInfo}>
            <Text style={styles.backupTitle}>Respaldo local</Text>
            <Text style={styles.backupText}>
              Guarda una copia .json o restaura la libreta.
            </Text>
          </View>

          <View style={styles.backupActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Exportar copia de respaldo"
              disabled={busy !== null}
              onPress={handleExport}
              style={({ pressed }) => [
                styles.backupButton,
                (pressed || busy !== null) && styles.pressed,
              ]}
            >
              {busy === 'export' ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <Ionicons name="download-outline" size={17} color={colors.ink} />
              )}
              <Text style={styles.backupButtonText}>Exportar</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Importar copia de respaldo"
              disabled={busy !== null}
              onPress={handleImport}
              style={({ pressed }) => [
                styles.backupButton,
                (pressed || busy !== null) && styles.pressed,
              ]}
            >
              {busy === 'import' ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <Ionicons name="folder-open-outline" size={17} color={colors.ink} />
              )}
              <Text style={styles.backupButtonText}>Importar</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.rangeCard}>
          <View style={styles.modeTabs}>
            <Pressable
              onPress={() => setMode('week')}
              style={[styles.modeTab, mode === 'week' && styles.modeTabActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === 'week' }}
            >
              <Text
                style={[styles.modeTabText, mode === 'week' && styles.modeTabTextActive]}
              >
                Semana
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setCustomStart(range.start);
                setCustomEnd(range.end);
                setRangeError(null);
                setMode('custom');
              }}
              style={[styles.modeTab, mode === 'custom' && styles.modeTabActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === 'custom' }}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === 'custom' && styles.modeTabTextActive,
                ]}
              >
                Rango
              </Text>
            </Pressable>
          </View>

          {mode === 'week' ? (
            <View style={styles.weekNav}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Semana anterior"
                onPress={() => shiftWeek(-1)}
                style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
              >
                <Ionicons name="chevron-back" size={20} color={colors.ink} />
              </Pressable>

              <View style={styles.rangeLabelWrap}>
                <Text style={styles.rangeLabel}>
                  {formatRangeLabel(range.start, range.end)}
                </Text>
                <Text style={styles.rangeSub}>
                  {isCurrentWeek ? 'Semana actual' : 'Semana seleccionada'}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Semana siguiente"
                onPress={() => shiftWeek(1)}
                style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.ink} />
              </Pressable>
            </View>
          ) : (
            <View>
              <Text style={styles.customRangeLabel}>
                {formatRangeLabel(appliedRange.start, appliedRange.end)}
              </Text>

              <View style={styles.customRow}>
                <View style={styles.customField}>
                  <Text style={styles.customFieldLabel}>Desde</Text>
                  <TextInput
                    value={customStart}
                    onChangeText={setCustomStart}
                    placeholder="AAAA-MM-DD"
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.customInput}
                    maxLength={10}
                    accessibilityLabel="Fecha inicial del rango"
                  />
                </View>
                <View style={styles.customField}>
                  <Text style={styles.customFieldLabel}>Hasta</Text>
                  <TextInput
                    value={customEnd}
                    onChangeText={setCustomEnd}
                    placeholder="AAAA-MM-DD"
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.customInput}
                    maxLength={10}
                    accessibilityLabel="Fecha final del rango"
                  />
                </View>
              </View>

              {rangeError ? <Text style={styles.rangeError}>{rangeError}</Text> : null}

              <Pressable
                onPress={applyCustomRange}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.applyButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.applyButtonText}>Aplicar rango</Text>
              </Pressable>
            </View>
          )}

          {mode === 'week' && !isCurrentWeek ? (
            <Pressable
              onPress={() => setAnchor(todayKey())}
              accessibilityRole="button"
              style={styles.todayLink}
            >
              <Text style={styles.todayLinkText}>Volver a la semana actual</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.netCard}>
          <Text style={styles.netLabel}>Resultado neto</Text>
          <Text
            style={[
              styles.netAmount,
              { color: summary.net >= 0 ? '#9BE8B8' : '#FFB4AB' },
            ]}
          >
            {formatMoney(summary.net)}
          </Text>
          <Text style={styles.netHint}>Ventas cobradas − gastos del rango</Text>

          <View style={styles.netDivider} />

          <View style={styles.netRow}>
            <View style={styles.netCol}>
              <Text style={styles.netSmallLabel}>Ventas cobradas</Text>
              <Text style={styles.netSmallValue}>{formatMoney(summary.collected)}</Text>
              <Text style={styles.netTiny}>
                {summary.salesCount}{' '}
                {summary.salesCount === 1 ? 'venta anotada' : 'ventas anotadas'}
              </Text>
            </View>
            <View style={styles.netCol}>
              <Text style={styles.netSmallLabel}>Gastos</Text>
              <Text style={styles.netSmallValue}>{formatMoney(summary.expenses)}</Text>
              <Text style={styles.netTiny}>
                {summary.expenseCount}{' '}
                {summary.expenseCount === 1 ? 'gasto' : 'gastos'}
              </Text>
            </View>
          </View>

          {summary.fromPayments > 0 ? (
            <Text style={styles.abonoNote}>
              Incluye {formatMoney(summary.fromPayments)} en abonos de fiados.
            </Text>
          ) : null}
        </View>

        <View style={styles.pendingCard}>
          <View style={styles.pendingIcon}>
            <Ionicons name="time-outline" size={20} color={colors.warning} />
          </View>
          <View style={styles.pendingBody}>
            <Text style={styles.pendingLabel}>Pendiente por cobrar</Text>
            <Text style={styles.pendingHint}>
              {summary.pendingCount === 0
                ? 'No hay fiados nuevos en este rango.'
                : `${summary.pendingCount} ${
                    summary.pendingCount === 1 ? 'fiado anotado' : 'fiados anotados'
                  } en este rango.`}
            </Text>
          </View>
          <Text style={styles.pendingAmount}>{formatMoney(summary.pending)}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Desglose por método (COP)</Text>

          {summary.byMethod
            .filter((item) => item.amount > 0 || !isLegacyPaymentMethod(item.method))
            .map((item) => {
              const { method, amount: total } = item;
              const percent =
                summary.collected > 0
                  ? Math.min(100, Math.round((total / summary.collected) * 100))
                  : 0;

              return (
                <View key={method} style={styles.methodRow}>
                  <View style={styles.methodTop}>
                    <Text style={styles.methodLabel}>
                      {PAYMENT_METHOD_EMOJI[method]} {PAYMENT_METHOD_LABELS[method]}
                    </Text>
                    <Text style={styles.methodAmount}>{formatMoney(total)}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${percent}%` }]} />
                  </View>
                </View>
              );
            })}

          <Text style={styles.cardFootnote}>
            Solo entradas de dinero. Los gastos se muestran aparte.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Compartir resumen del cuadre"
          onPress={handleShare}
          style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
        >
          <Ionicons name="logo-whatsapp" size={21} color={colors.white} />
          <Text style={styles.shareText}>Compartir resumen</Text>
        </Pressable>
        <Text style={styles.shareHint}>
          Se abre el menú del teléfono para enviarlo por WhatsApp u otra app.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl * 1.5,
  },
  header: {
    marginBottom: spacing.lg,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  title: {
    marginTop: 2,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: colors.ink,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  mt: {
    marginBottom: spacing.md,
  },
  backupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  backupInfo: {
    flex: 1,
  },
  backupTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  backupText: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  backupActions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  backupButton: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  backupButtonText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.inkSoft,
  },
  pressed: {
    opacity: 0.65,
  },
  rangeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  modeTabs: {
    flexDirection: 'row',
    gap: spacing.xs,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.pill,
    padding: 3,
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: {
    backgroundColor: colors.ink,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
  },
  modeTabTextActive: {
    color: colors.white,
  },
  weekNav: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rangeLabelWrap: {
    flex: 1,
    alignItems: 'center',
  },
  rangeLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  rangeSub: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
    color: colors.faint,
  },
  todayLink: {
    marginTop: spacing.sm,
    alignSelf: 'center',
    padding: spacing.xs,
  },
  todayLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
  },
  customRangeLabel: {
    marginTop: spacing.md,
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  customRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  customField: {
    flex: 1,
  },
  customFieldLabel: {
    marginBottom: 4,
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  customInput: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
  },
  rangeError: {
    marginTop: spacing.sm,
    fontSize: 12,
    fontWeight: '600',
    color: colors.danger,
  },
  applyButton: {
    marginTop: spacing.md,
    minHeight: 46,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.white,
  },
  netCard: {
    borderRadius: radius.xl,
    backgroundColor: colors.ink,
    padding: spacing.xl,
    ...shadow.floating,
  },
  netLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  netAmount: {
    marginTop: spacing.xs,
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1.2,
  },
  netHint: {
    marginTop: 2,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.55)',
  },
  netDivider: {
    height: 1,
    marginVertical: spacing.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  netRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  netCol: {
    flex: 1,
  },
  netSmallLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  netSmallValue: {
    marginTop: 2,
    fontSize: 20,
    fontWeight: '800',
    color: colors.white,
  },
  netTiny: {
    marginTop: 2,
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  abonoNote: {
    marginTop: spacing.md,
    fontSize: 11,
    fontWeight: '600',
    color: '#9BE8B8',
  },
  pendingCard: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  pendingIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBody: {
    flex: 1,
  },
  pendingLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.warning,
  },
  pendingHint: {
    marginTop: 2,
    fontSize: 11,
    color: colors.warning,
    opacity: 0.85,
  },
  pendingAmount: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.warning,
  },
  card: {
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: spacing.md,
  },
  methodRow: {
    marginBottom: spacing.md,
  },
  methodTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  methodLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.inkSoft,
  },
  methodAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  cardFootnote: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.faint,
  },
  shareButton: {
    marginTop: spacing.lg,
    minHeight: 58,
    borderRadius: radius.lg,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  shareText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.white,
  },
  shareHint: {
    marginTop: spacing.sm,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    color: colors.faint,
  },
});
