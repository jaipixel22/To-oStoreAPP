import {
  CURRENCY_CODE,
  PAYMENT_METHOD_LABELS,
  STORE_NAME,
} from './constants';
import { formatRangeLabel } from './dates';
import { formatMoney } from './money';
import type { RangeSummary } from './types';

/**
 * Texto limpio del cuadre para compartir por WhatsApp.
 * Función pura, sin dependencias de React Native.
 */
export function buildSummaryText(summary: RangeSummary): string {
  const lines: string[] = [
    `📊 Cuadre ${STORE_NAME} (${CURRENCY_CODE})`,
    `Moneda: ${CURRENCY_CODE} (pesos colombianos)`,
    formatRangeLabel(summary.start, summary.end),
    '',
    `Ventas cobradas: ${formatMoney(summary.collected)}`,
  ];

  for (const item of summary.byMethod) {
    if (item.amount > 0) {
      lines.push(`  • ${PAYMENT_METHOD_LABELS[item.method]}: ${formatMoney(item.amount)}`);
    }
  }

  if (summary.fromPayments > 0) {
    lines.push(`  (incluye ${formatMoney(summary.fromPayments)} en abonos)`);
  }

  lines.push(
    `Ventas pendientes: ${formatMoney(summary.pending)}${
      summary.pendingCount > 0 ? ` (${summary.pendingCount})` : ''
    }`,
    `Gastos: ${formatMoney(summary.expenses)}`,
    '',
    `Resultado neto: ${formatMoney(summary.net)}`,
  );

  return lines.join('\n');
}
