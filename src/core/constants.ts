import type { MovementStatus, MovementType, PaymentMethod } from './types';

/** Moneda de trabajo: pesos colombianos (sin centavos). */
export const CURRENCY = '$';
export const CURRENCY_CODE = 'COP';
export const CURRENCY_NAME = 'Pesos colombianos';

/**
 * Métodos seleccionables en formularios y reportes nuevos
 * (los habituales en Cúcuta / Colombia).
 */
export const PAYMENT_METHODS: PaymentMethod[] = [
  'cash',
  'nequi',
  'daviplata',
  'transfer',
  'card',
];

/** Métodos antiguos que pueden venir de una base o respaldo previo. */
export const LEGACY_PAYMENT_METHODS: PaymentMethod[] = ['mobile'];

/** Todos los métodos, incluidos los legados, para totales y compatibilidad. */
export const ALL_PAYMENT_METHODS: PaymentMethod[] = [
  ...PAYMENT_METHODS,
  ...LEGACY_PAYMENT_METHODS,
];

export function isLegacyPaymentMethod(method: PaymentMethod): boolean {
  return LEGACY_PAYMENT_METHODS.includes(method);
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transfer: 'Transferencia',
  card: 'Datáfono',
  mobile: 'Pago Móvil (antiguo)',
};

export const PAYMENT_METHOD_EMOJI: Record<PaymentMethod, string> = {
  cash: '💵',
  nequi: '💜',
  daviplata: '🔴',
  transfer: '🏦',
  card: '💳',
  mobile: '📱',
};

/**
 * Alias aceptados al leer datos antiguos o respaldos escritos a mano.
 * Las claves internas se conservan; las etiquetas viejas se traducen.
 */
const PAYMENT_METHOD_ALIASES: Record<string, PaymentMethod> = {
  cash: 'cash',
  efectivo: 'cash',
  nequi: 'nequi',
  daviplata: 'daviplata',
  transfer: 'transfer',
  transferencia: 'transfer',
  bancolombia: 'transfer',
  card: 'card',
  datafono: 'card',
  'datáfono': 'card',
  tarjeta: 'card',
  punto: 'card',
  mobile: 'mobile',
  'pago movil': 'mobile',
  'pago móvil': 'mobile',
  pago_movil: 'mobile',
};

/**
 * Convierte una clave, etiqueta o variante al método interno.
 * Devuelve null si no se reconoce (el llamador decide el respaldo seguro).
 */
export function normalizePaymentMethod(value: unknown): PaymentMethod | null {
  if (typeof value !== 'string') {
    return null;
  }

  const key = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return PAYMENT_METHOD_ALIASES[key] ?? null;
}

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  sale: 'Venta',
  expense: 'Gasto',
};

export const MOVEMENT_STATUS_LABELS: Record<MovementStatus, string> = {
  paid: 'Pagado',
  pending: 'Pendiente',
};

/** Chips de concepto rápido para anotar en pocos toques. */
export const QUICK_CONCEPTS = [
  'Calzado',
  'Ropa',
  'Balón',
  'Accesorio',
  'Bebida',
  'Otro',
];

export const STORE_NAME = 'ToñoStore';
