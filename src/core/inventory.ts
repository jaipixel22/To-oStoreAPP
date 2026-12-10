import { normalizeAmount, sumAmounts } from './money';
import type { InventoryItem, Movement, SaleLine } from './types';

/** Total de una línea de venta: cantidad × precio unitario. */
export function saleLineTotal(line: SaleLine): number {
  return normalizeAmount(line.quantity * line.unitPrice);
}

/** Total de una venta compuesta por varias líneas del inventario. */
export function saleLinesTotal(lines: SaleLine[] | null | undefined): number {
  return sumAmounts((lines ?? []).map(saleLineTotal));
}

/** Texto corto para mostrar qué se vendió: "2 × Camisa · 1 × Gorra". */
export function saleItemsLabel(lines: SaleLine[] | null | undefined): string {
  return (lines ?? [])
    .map((line) => `${line.quantity} × ${line.name}`)
    .join(' · ');
}

/** Concepto automático de una venta a partir de los productos elegidos. */
export function saleItemsConcept(
  lines: SaleLine[] | null | undefined,
  maxLength = 80,
): string {
  const names = Array.from(
    new Set(
      (lines ?? [])
        .map((line) => line.name.trim())
        .filter(Boolean),
    ),
  );
  return names.join(', ').slice(0, maxLength);
}

/**
 * Unidades vendidas por producto, sumando todas las ventas que tienen líneas
 * de inventario. Sirve para mostrar "vendidos" en cada producto.
 */
export function getSoldQuantities(movements: Movement[]): Record<string, number> {
  const sold: Record<string, number> = {};

  for (const movement of movements) {
    if (movement.type !== 'sale' || !movement.items) {
      continue;
    }
    for (const line of movement.items) {
      sold[line.itemId] = (sold[line.itemId] ?? 0) + line.quantity;
    }
  }

  return sold;
}

export type StockLevel = 'ok' | 'low' | 'out';

/** Nivel de existencias para pintar alertas en la pantalla de inventario. */
export function itemStockLevel(item: InventoryItem): StockLevel {
  if (item.stock <= 0) {
    return 'out';
  }
  if (item.stock <= item.minStock) {
    return 'low';
  }
  return 'ok';
}

export interface InventoryStats {
  itemCount: number;
  /** Unidades disponibles (solo stock positivo). */
  unitCount: number;
  /** Valor del inventario al costo. */
  costValue: number;
  /** Valor potencial de venta al precio actual. */
  saleValue: number;
  /** Productos agotados o en su nivel mínimo. */
  lowStockCount: number;
  outOfStockCount: number;
}

export function getInventoryStats(items: InventoryItem[]): InventoryStats {
  return {
    itemCount: items.length,
    unitCount: items.reduce((sum, item) => sum + Math.max(0, item.stock), 0),
    costValue: sumAmounts(items.map((item) => item.cost * Math.max(0, item.stock))),
    saleValue: sumAmounts(items.map((item) => item.price * Math.max(0, item.stock))),
    lowStockCount: items.filter((item) => itemStockLevel(item) !== 'ok').length,
    outOfStockCount: items.filter((item) => itemStockLevel(item) === 'out').length,
  };
}
