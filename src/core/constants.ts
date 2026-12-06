import type { MovementStatus, MovementType, PaymentMethod } from './types';

export const CURRENCY = '$';

export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'mobile', 'card', 'transfer'];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  mobile: 'Pago Móvil',
  card: 'Punto',
  transfer: 'Transferencia',
};

export const PAYMENT_METHOD_EMOJI: Record<PaymentMethod, string> = {
  cash: '💵',
  mobile: '📱',
  card: '💳',
  transfer: '🏦',
};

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
