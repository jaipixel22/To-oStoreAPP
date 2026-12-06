import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  formatDateLabel,
  formatLongDate,
  formatMoney,
  getSaleBalances,
  movementsForDay,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  summarizeDay,
  todayKey,
  type Movement,
  type SaleBalance,
} from '../../core';
import { ErrorBanner, LoadingBlock } from '../../components/Feedback';
import MovementFormModal from '../../components/MovementFormModal';
import StatusBadge from '../../components/StatusBadge';
import { useLedger } from '../../data/LedgerProvider';
import { colors, radius, shadow, spacing } from '../../theme';

function MovementRow({
  movement,
  balance,
  onPress,
}: {
  movement: Movement;
  balance?: SaleBalance;
  onPress: () => void;
}) {
  const isSale = movement.type === 'sale';
  const pending = movement.status === 'pending';
  const remaining = balance?.remaining ?? 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isSale ? 'Venta' : 'Gasto'} de ${movement.concept} por ${formatMoney(
        movement.amount,
      )}. Toca para editar.`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View
        style={[
          styles.rowIcon,
          { backgroundColor: isSale ? colors.successSoft : colors.dangerSoft },
        ]}
      >
        <Ionicons
          name={isSale ? 'arrow-up' : 'arrow-down'}
          size={18}
          color={isSale ? colors.success : colors.danger}
        />
      </View>

      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={styles.rowConcept} numberOfLines={1}>
            {movement.concept}
          </Text>
          <Text
            style={[
              styles.rowAmount,
              { color: isSale ? colors.success : colors.danger },
            ]}
          >
            {isSale ? '+' : '−'}
            {formatMoney(movement.amount)}
          </Text>
        </View>

        <View style={styles.rowMeta}>
          <Text style={styles.rowMethod}>
            {PAYMENT_METHOD_EMOJI[movement.paymentMethod]}{' '}
            {PAYMENT_METHOD_LABELS[movement.paymentMethod]}
          </Text>
          {pending ? <StatusBadge status="pending" /> : null}
        </View>

        {pending && movement.customerName ? (
          <Text style={styles.rowCustomer} numberOfLines={1}>
            {movement.customerName}
            {remaining > 0 && remaining < movement.amount
              ? ` · debe ${formatMoney(remaining)}`
              : ''}
          </Text>
        ) : null}
      </View>

      <Ionicons name="chevron-forward" size={16} color={colors.faint} />
    </Pressable>
  );
}

export default function NotebookScreen() {
  const { movements, payments, loading, error, refresh } = useLedger();

  const [today, setToday] = useState(todayKey());
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setToday(todayKey());
    }, []),
  );

  const summary = useMemo(
    () => summarizeDay(movements, payments, today),
    [movements, payments, today],
  );

  const dayMovements = useMemo(
    () => movementsForDay(movements, today),
    [movements, today],
  );

  const balanceById = useMemo(() => {
    const map = new Map<string, SaleBalance>();
    for (const balance of getSaleBalances(movements, payments)) {
      map.set(balance.movement.id, balance);
    }
    return map;
  }, [movements, payments]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  function openNewMovement() {
    setEditing(null);
    setFormVisible(true);
  }

  function openEdit(movement: Movement) {
    setEditing(movement);
    setFormVisible(true);
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <LoadingBlock label="Abriendo la libreta…" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={dayMovements}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.ink}
            colors={[colors.ink]}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerWrap}>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>ToñoStore</Text>
                <Text style={styles.title}>Libreta</Text>
                <Text style={styles.date}>{formatLongDate(today)}</Text>
              </View>
              <View style={styles.dayBadge}>
                <Text style={styles.dayBadgeText}>{formatDateLabel(today)}</Text>
              </View>
            </View>

            {error ? (
              <View style={styles.errorWrap}>
                <ErrorBanner message={error} onRetry={() => void refresh()} />
              </View>
            ) : null}

            <View style={styles.hero}>
              <Text style={styles.heroLabel}>Cobrado hoy</Text>
              <Text style={styles.heroAmount}>{formatMoney(summary.collected)}</Text>

              <View style={styles.heroDivider} />

              <View style={styles.heroRow}>
                <View style={styles.heroCol}>
                  <Text style={styles.heroSmallLabel}>Balance del día</Text>
                  <Text
                    style={[
                      styles.heroSmallValue,
                      { color: summary.net >= 0 ? '#8FE3B0' : '#FFB4AB' },
                    ]}
                  >
                    {formatMoney(summary.net)}
                  </Text>
                </View>
                <View style={styles.heroCol}>
                  <Text style={styles.heroSmallLabel}>Fiado de hoy</Text>
                  <Text style={styles.heroSmallValue}>
                    {formatMoney(summary.pending)}
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Anotar movimiento"
              onPress={openNewMovement}
              style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
            >
              <View style={styles.ctaIcon}>
                <Ionicons name="add" size={22} color={colors.accent} />
              </View>
              <Text style={styles.ctaText}>Anotar Movimiento</Text>
            </Pressable>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Movimientos de hoy</Text>
              <Text style={styles.sectionCount}>
                {dayMovements.length}{' '}
                {dayMovements.length === 1 ? 'anotación' : 'anotaciones'}
              </Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <MovementRow
            movement={item}
            balance={balanceById.get(item.id)}
            onPress={() => openEdit(item)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="pencil" size={24} color={colors.muted} />
            </View>
            <Text style={styles.emptyTitle}>La libreta está limpia</Text>
            <Text style={styles.emptyText}>
              Anota la primera venta o gasto del día con el botón de arriba.
            </Text>
          </View>
        }
        ListFooterComponent={
          dayMovements.length > 0 ? (
            <Text style={styles.footerHint}>
              Toca una anotación para corregirla o eliminarla.
            </Text>
          ) : undefined
        }
      />

      <MovementFormModal
        visible={formVisible}
        initial={editing}
        onClose={() => setFormVisible(false)}
      />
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
    paddingBottom: spacing.xxl,
  },
  headerWrap: {
    paddingTop: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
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
  date: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
    textTransform: 'capitalize',
  },
  dayBadge: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.inkSoft,
    textTransform: 'capitalize',
  },
  errorWrap: {
    marginTop: spacing.lg,
  },
  hero: {
    marginTop: spacing.xl,
    borderRadius: radius.xl,
    padding: spacing.xl,
    backgroundColor: colors.ink,
    ...shadow.floating,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  heroAmount: {
    marginTop: spacing.xs,
    fontSize: 42,
    fontWeight: '800',
    letterSpacing: -1.2,
    color: colors.white,
  },
  heroDivider: {
    height: 1,
    marginVertical: spacing.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  heroCol: {
    flex: 1,
  },
  heroSmallLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  heroSmallValue: {
    marginTop: 2,
    fontSize: 19,
    fontWeight: '800',
    color: colors.white,
  },
  cta: {
    marginTop: spacing.lg,
    minHeight: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    ...shadow.card,
  },
  ctaPressed: {
    opacity: 0.86,
  },
  ctaIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  ctaText: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: 0.2,
  },
  sectionHeader: {
    marginTop: spacing.xxl,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.faint,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowPressed: {
    opacity: 0.72,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 3,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowConcept: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  rowAmount: {
    fontSize: 15,
    fontWeight: '800',
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowMethod: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  rowCustomer: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warning,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    marginTop: spacing.md,
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
  },
  emptyText: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: colors.muted,
  },
  footerHint: {
    marginTop: spacing.md,
    fontSize: 12,
    textAlign: 'center',
    color: colors.faint,
  },
});
