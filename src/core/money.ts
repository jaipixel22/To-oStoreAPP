import { CURRENCY } from './constants';

/**
 * Formatea un monto entero en pesos colombianos: "$ 45.000".
 * Se implementa manualmente para no depender de Intl en el dispositivo.
 * En COP no se muestran centavos.
 */
export function formatMoney(amount: number, currency: string = CURRENCY): string {
  const rounded = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = rounded < 0 ? '-' : '';
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${sign}${currency} ${grouped}`;
}

/**
 * Interpreta montos en COP escritos por una persona.
 * En Colombia se usa el punto para los miles y no se manejan centavos:
 * "50000", "50.000", "$ 1.250.000" y "45,000" se leen como enteros.
 * Si el texto trae un separador decimal con 1–2 dígitos, se redondea al peso.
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
  const lastSeparator = Math.max(lastComma, lastDot);

  if (lastSeparator >= 0) {
    const decimals = value.slice(lastSeparator + 1);
    const parts = value.split(/[.,]/);
    const hasBothSeparators = lastComma >= 0 && lastDot >= 0;

    // "50.000", "1.250.000" o "45,000": separadores de miles.
    const looksLikeThousands =
      decimals.length === 3 &&
      (hasBothSeparators || parts.length === 2 || parts[0].length <= 3);

    if (looksLikeThousands) {
      value = value.replace(/[.,]/g, '');
    } else if (decimals.length <= 2) {
      // "50000,50" o "12,5": se redondea a pesos enteros.
      const integerPart = value.slice(0, lastSeparator).replace(/[.,]/g, '');
      value = `${integerPart}.${decimals}`;
    } else {
      // Caso ambiguo: se asume que todos los separadores son de miles.
      value = value.replace(/[.,]/g, '');
    }
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Math.round(parsed);
}

export function sumAmounts(amounts: number[]): number {
  return Math.round(amounts.reduce((total, amount) => total + amount, 0));
}

/** Normaliza a pesos enteros: en COP la tienda no usa centavos. */
export function normalizeAmount(amount: number): number {
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}
