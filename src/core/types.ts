/**
 * Tipos compartidos del dominio de ToñoStore.
 * Este módulo es puro: no importa React Native ni Expo.
 */

export type DateKey = string; // Formato local: YYYY-MM-DD

export type PaymentMethod =
  | 'cash'
  | 'nequi'
  | 'daviplata'
  | 'transfer'
  | 'card'
  /** Legado: "Pago Móvil" de versiones anteriores. Solo lectura. */
  | 'mobile';

export type MovementType = 'sale' | 'expense';

export type MovementStatus = 'paid' | 'pending';

/**
 * Línea de una venta vinculada al inventario.
 * Guarda una foto del nombre y del precio para conservar el histórico aunque
 * el producto se edite o se elimine después.
 */
export interface SaleLine {
  itemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

/** Producto del inventario de la tienda. */
export interface InventoryItem {
  id: string;
  name: string;
  category: string | null;
  /** Talla, color u otra variante. */
  variant: string | null;
  /** Costo unitario (COP). */
  cost: number;
  /** Precio de venta unitario (COP). */
  price: number;
  /** Unidades disponibles. Puede quedar negativo si se vendió de más. */
  stock: number;
  /** Alerta cuando el stock llega a este número. */
  minStock: number;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface Movement {
  id: string;
  type: MovementType;
  /** Monto total del movimiento (venta o gasto). Siempre > 0. */
  amount: number;
  concept: string;
  /** Método con el que se registró la venta pagada al momento. */
  paymentMethod: PaymentMethod;
  status: MovementStatus;
  /** Solo para ventas pendientes (fiados/apartados). */
  customerName: string | null;
  /** Productos del inventario vendidos (solo ventas). Opcional por compatibilidad. */
  items?: SaleLine[] | null;
  /** Día en que se anotó el movimiento. */
  occurredOn: DateKey;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

/**
 * Abono o pago parcial/total de una venta pendiente.
 * El monto pagado de una venta se calcula sumando sus abonos; si no tiene
 * abonos y está `paid`, se considera cobrada completa en `occurredOn`.
 */
export interface Payment {
  id: string;
  movementId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  /** Día en que se recibió el dinero (puede ser posterior a la venta). */
  paidOn: DateKey;
  createdAt: string; // ISO 8601
}

export interface DateRange {
  start: DateKey;
  end: DateKey;
}

export interface MethodTotal {
  method: PaymentMethod;
  amount: number;
}

export interface IncomeEvent {
  movementId: string;
  date: DateKey;
  amount: number;
  method: PaymentMethod;
  source: 'sale' | 'payment';
}

export interface SaleBalance {
  movement: Movement;
  paid: number;
  remaining: number;
}

export interface RangeSummary {
  start: DateKey;
  end: DateKey;
  /** Todo el dinero que entró por ventas y abonos en el rango. */
  collected: number;
  /** Parte de `collected` que corresponde a ventas pagadas al momento. */
  fromSales: number;
  /** Parte de `collected` que corresponde a abonos de ventas pendientes. */
  fromPayments: number;
  /** Saldo pendiente de ventas anotadas dentro del rango. */
  pending: number;
  pendingCount: number;
  /** Gastos pagados dentro del rango (los pendientes no restan hasta pagarse). */
  expenses: number;
  expenseCount: number;
  /** collected - expenses */
  net: number;
  byMethod: MethodTotal[];
  salesCount: number;
}

export interface OutstandingSummary {
  sales: SaleBalance[];
  total: number;
  count: number;
}
