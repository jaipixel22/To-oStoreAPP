import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  formatDateLabel,
  formatMoney,
  getOutstandingSales,
  type SaleBalance,
} from '../../core';
import { EmptyState, ErrorBanner, LoadingBlock } from '../../components/Feedback';
import PaymentModal from '../../components/PaymentModal';
import StatusBadge from '../../components/StatusBadge';
import { useLedger } from '../../data/LedgerProvider';
import { colors, radius, shadow, spacing } from '../../theme';

function initials(name: string | null): string {
  if (!name) {
    return '?';
  }

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function PendingCard({
  sale,
  onPayment,
}: {
  sale: SaleBalance;
  onPayment: (mode: 'abono' | 'settle') => void;
}) {
  const { movement } = sale;
  const percent =
    movement.amount > 0 ? Math.round((sale.paid / movement.amount) * 100) : 0;

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(movement.customerName)}</Text>
        </View>

        <View style={styles.cardInfo}>
          <Text style={styles.customer} numberOfLines={1}>
            {movement.customerName ?? 'Cliente sin nombre'}
          </Text>
          <Text style={styles.concept} numberOfLines={1}>
            {movement.concept}
          </Text>
          <Text style={styles.date}>
            Anotado el {formatDateLabel(movement.occurredOn)}
          </Text>
        </View>

        <View style={styles.cardAmounts}>
          <Text style={styles.remaining}>{formatMoney(sale.remaining)}</Text>
          <StatusBadge status="pending" />
        </View>
      </View>

      <View style={styles.progressHeader}>
        <Text style={styles.progressText}>
          Abonado {formatMoney(sale.paid)} de {formatMoney(movement.amount)}
        </Text>
        <Text style={styles.progressPercent}>{percent}%</Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${percent}%` }]} />
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Registrar abono de ${movement.customerName ?? 'cliente'}`}
          onPress={() => onPayment('abono')}
          style={({ pressed }) => [
            styles.actionButton,
            styles.actionSecondary,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="add" size={17} color={colors.ink} />
          <Text style={styles.actionSecondaryText}>Abonar</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Cobrar todo el saldo de ${
            movement.customerName ?? 'cliente'
          }`}
          onPress={() => onPayment('settle')}
          style={({ pressed }) => [
            styles.actionButton,
            styles.actionPrimary,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="checkmark" size={17} color={colors.white} />
          <Text style={styles.actionPrimaryText}>Cobrar todo</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function PendingScreen() {
  const { movements, payments, loading, error, refresh } = useLedger();

  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<SaleBalance | null>(null);
  const [paymentMode, setPaymentMode] = useState<'abono' | 'settle'>('abono');
  const [paymentVisible, setPaymentVisible] = useState(false);

  const outstanding = useMemo(
    () => getOutstandingSales(movements, payments, query),
    [movements, payments, query],
  );

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  function openPayment(sale: SaleBalance, mode: 'abono' | 'settle') {
    setSelected(sale);
    setPaymentMode(mode);
    setPaymentVisible(true);
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <LoadingBlock label="Buscando fiados…" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={outstanding.sales}
        keyExtractor={(item) => item.movement.id}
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
          <View>
            <View style={styles.header}>
              <Text style={styles.eyebrow}>Fiados y apartados</Text>
              <Text style={styles.title}>Pendientes</Text>
              <Text style={styles.subtitle}>
                Lo que falta por cobrar, con abonos que se reflejan al instante.
              </Text>
            </View>

            {error ? (
              <View style={styles.errorWrap}>
                <ErrorBanner message={error} onRetry={() => void refresh()} />
              </View>
            ) : null}

            <View style={styles.totalCard}>
              <View style={styles.totalIcon}>
                <Ionicons name="wallet-outline" size={22} color={colors.ink} />
              </View>
              <View style={styles.totalBody}>
                <Text style={styles.totalLabel}>Total por cobrar</Text>
                <Text style={styles.totalAmount}>
                  {formatMoney(outstanding.total)}
                </Text>
              </View>
              <View style={styles.totalCount}>
                <Text style={styles.totalCountNumber}>{outstanding.count}</Text>
                <Text style={styles.totalCountLabel}>
                  {outstanding.count === 1 ? 'cliente' : 'clientes'}
                </Text>
              </View>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search" size={18} color={colors.faint} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Buscar cliente o concepto…"
                placeholderTextColor={colors.faint}
                style={styles.searchInput}
                autoCorrect={false}
                accessibilityLabel="Buscar pendientes"
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Limpiar búsqueda"
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={18} color={colors.faint} />
                </Pressable>
              ) : null}
            </View>

            {outstanding.sales.length > 0 ? (
              <Text style={styles.listHint}>
                Ordenados del más antiguo al más reciente.
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <PendingCard sale={item} onPayment={(mode) => openPayment(item, mode)} />
        )}
        ListEmptyComponent={
          query ? (
            <EmptyState
              icon="search"
              title="Sin coincidencias"
              message={`No encontramos pendientes para “${query}”.`}
            />
          ) : (
            <EmptyState
              icon="checkmark-done-circle-outline"
              title="Todo cobrado"
              message="Cuando anotes una venta pendiente aparecerá aquí con su saldo."
            />
          )
        }
      />

      <PaymentModal
        visible={paymentVisible}
        sale={selected}
        mode={paymentMode}
        onClose={() => setPaymentVisible(false)}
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
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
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
  errorWrap: {
    marginBottom: spacing.md,
  },
  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.xl,
    padding: spacing.lg,
    ...shadow.card,
  },
  totalIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  totalBody: {
    flex: 1,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.warning,
  },
  totalAmount: {
    marginTop: 2,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: colors.ink,
  },
  totalCount: {
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  totalCountNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.ink,
  },
  totalCountLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warning,
  },
  searchWrap: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    paddingVertical: spacing.sm,
  },
  listHint: {
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    fontSize: 11,
    color: colors.faint,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.accentInk,
  },
  cardInfo: {
    flex: 1,
    gap: 1,
  },
  customer: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
  },
  concept: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkSoft,
  },
  date: {
    fontSize: 11,
    color: colors.faint,
  },
  cardAmounts: {
    alignItems: 'flex-end',
    gap: 4,
  },
  remaining: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
  },
  progressHeader: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progressText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  progressPercent: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.success,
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
    backgroundColor: colors.success,
  },
  actions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionSecondary: {
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  actionSecondaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  actionPrimary: {
    backgroundColor: colors.ink,
  },
  actionPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
});
