import {
  PAYMENT_METHODS,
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
    `📊 Cuadre ${STORE_NAME}`,
    formatRangeLabel(summary.start, summary.end),
    '',
    `Ventas cobradas: ${formatMoney(summary.collected)}`,
  ];

  for (const method of PAYMENT_METHODS) {
    const total = summary.byMethod.find((item) => item.method === method)?.amount ?? 0;
    if (total > 0) {
      lines.push(`  • ${PAYMENT_METHOD_LABELS[method]}: ${formatMoney(total)}`);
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
