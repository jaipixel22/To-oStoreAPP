import { StyleSheet, Text, View } from 'react-native';

import type { MovementStatus } from '../core';
import { colors, radius, spacing } from '../theme';

export default function StatusBadge({
  status,
  label,
}: {
  status: MovementStatus;
  label?: string;
}) {
  const pending = status === 'pending';

  return (
    <View style={[styles.badge, pending ? styles.pending : styles.paid]}>
      <View style={[styles.dot, pending ? styles.dotPending : styles.dotPaid]} />
      <Text style={[styles.text, pending ? styles.textPending : styles.textPaid]}>
        {label ?? (pending ? 'Pendiente' : 'Pagado')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  paid: {
    backgroundColor: colors.successSoft,
  },
  pending: {
    backgroundColor: colors.warningSoft,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotPaid: {
    backgroundColor: colors.success,
  },
  dotPending: {
    backgroundColor: colors.warning,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
  textPaid: {
    color: colors.success,
  },
  textPending: {
    color: colors.warning,
  },
});
