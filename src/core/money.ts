import { CURRENCY } from './constants';

/**
 * Formatea un monto como "$1,234.56" (o "-$12.00" si es negativo).
 * Se implementa manualmente para no depender de Intl en el dispositivo.
 */
export function formatMoney(amount: number, currency: string = CURRENCY): string {
  if (!Number.isFinite(amount)) {
    return `${currency}0.00`;
  }

  const sign = amount < 0 ? '-' : '';
  const [integer, decimals] = Math.abs(amount).toFixed(2).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return `${sign}${currency}${grouped}.${decimals}`;
}

/**
 * Interpreta montos escritos por una persona:
 * "12", "12,50", "1.234,56", "1,234.56", "$ 18.75".
 * Devuelve null si no es un número positivo válido.
 */
export function parseAmount(raw: string): number | null {
  if (typeof raw !== 'string') {
    return null;
  }

  let value = raw.trim().replace(/\s/g, '').replace(/[^\d.,]/g, '');
  if (!value || !/\d/.test(value)) {
    return null;
  }

  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      // 1.234,56 → formato latino
      value = value.replace(/\./g, '').replace(',', '.');
    } else {
      // 1,234.56 → formato inglés
      value = value.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    value = value.replace(',', '.');
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

export function sumAmounts(amounts: number[]): number {
  return Math.round(amounts.reduce((total, amount) => total + amount, 0) * 100) / 100;
}

/** Normaliza un monto a 2 decimales para guardarlo de forma consistente. */
export function normalizeAmount(amount: number): number {
  return Math.round(amount * 100) / 100;
}
