import {
  normalizeAmount,
  normalizePaymentMethod,
  saleItemsConcept,
  saleLinesTotal,
  todayKey,
  type DateKey,
  type InventoryItem,
  type Movement,
  type MovementStatus,
  type MovementType,
  type Payment,
  type PaymentMethod,
  type SaleLine,
} from '@core';
import { getDb } from './database';

export interface Ledger {
  movements: Movement[];
  payments: Payment[];
  inventory: InventoryItem[];
}

export interface MovementInput {
  type: MovementType;
  amount: number;
  concept: string;
  paymentMethod: PaymentMethod;
  status: MovementStatus;
  customerName?: string | null;
  /** Productos del inventario vendidos (solo ventas). */
  items?: SaleLine[] | null;
  occurredOn?: DateKey;
}

export interface PaymentInput {
  amount: number;
  paymentMethod: PaymentMethod;
  paidOn?: DateKey;
}

export interface InventoryItemInput {
  name: string;
  category?: string | null;
  variant?: string | null;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
}

type Database = Awaited<ReturnType<typeof getDb>>;

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Limpia y fusiona las líneas de una venta. Devuelve null cuando no hay
 * productos válidos (así las ventas viejas o los gastos siguen funcionando).
 */
function normalizeSaleLines(items: SaleLine[] | null | undefined): SaleLine[] | null {
  if (!items || items.length === 0) {
    return null;
  }

  const merged = new Map<string, SaleLine>();

  for (const raw of items) {
    const itemId = typeof raw?.itemId === 'string' ? raw.itemId.trim() : '';
    const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
    const quantity = Math.round(Number(raw?.quantity));
    const unitPrice = normalizeAmount(Number(raw?.unitPrice));

    if (!itemId || !name || !Number.isFinite(quantity) || quantity <= 0 || unitPrice < 0) {
      continue;
    }

    const previous = merged.get(itemId);
    if (previous) {
      previous.quantity += quantity;
    } else {
      merged.set(itemId, { itemId, name, quantity, unitPrice });
    }
  }

  return merged.size > 0 ? [...merged.values()] : null;
}

function normalizeMovementInput(input: MovementInput): {
  type: MovementType;
  amount: number;
  concept: string;
  paymentMethod: PaymentMethod;
  status: MovementStatus;
  customerName: string | null;
  items: SaleLine[] | null;
  occurredOn: DateKey;
} {
  const type = input.type;
  const items = type === 'sale' ? normalizeSaleLines(input.items) : null;
  const amount = normalizeAmount(items ? saleLinesTotal(items) : input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('El monto debe ser mayor que cero.');
  }

  let concept = input.concept.trim();
  if (!concept && items) {
    concept = saleItemsConcept(items);
  }
  if (!concept) {
    throw new Error('Escribe un concepto para el movimiento.');
  }

  const status: MovementStatus = type === 'expense' ? 'paid' : input.status;
  const customerName = status === 'pending' ? input.customerName?.trim() || null : null;

  if (status === 'pending' && !customerName) {
    throw new Error('Un fiado/apartado necesita el nombre del cliente.');
  }

  return {
    type,
    amount,
    concept,
    paymentMethod: normalizePaymentMethod(input.paymentMethod) ?? 'cash',
    status,
    customerName,
    items,
    occurredOn: input.occurredOn ?? todayKey(),
  };
}

function normalizeMovement(raw: Movement): Movement {
  return {
    ...raw,
    amount: normalizeAmount(raw.amount),
    paymentMethod: normalizePaymentMethod(raw.paymentMethod) ?? 'cash',
    customerName: raw.customerName?.trim() || null,
    items: normalizeSaleLines(raw.items),
  };
}

function normalizePayment(raw: Payment): Payment {
  return {
    ...raw,
    amount: normalizeAmount(raw.amount),
    paymentMethod: normalizePaymentMethod(raw.paymentMethod) ?? 'cash',
  };
}

function normalizeInventoryItem(raw: InventoryItem): InventoryItem {
  const now = new Date().toISOString();
  return {
    ...raw,
    name: raw.name?.trim() || 'Producto',
    category: raw.category?.trim() || null,
    variant: raw.variant?.trim() || null,
    cost: Math.max(0, normalizeAmount(raw.cost)),
    price: Math.max(0, normalizeAmount(raw.price)),
    stock: normalizeAmount(raw.stock),
    minStock: Math.max(0, normalizeAmount(raw.minStock)),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
}

function normalizeInventoryInput(input: InventoryItemInput): {
  name: string;
  category: string | null;
  variant: string | null;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
} {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Escribe el nombre del producto.');
  }

  const price = normalizeAmount(input.price);
  if (price <= 0) {
    throw new Error('El precio de venta debe ser mayor que cero.');
  }

  const cost = Math.max(0, normalizeAmount(input.cost));
  const stock = Math.round(Number(input.stock));
  if (!Number.isFinite(stock) || stock < 0) {
    throw new Error('La cantidad disponible debe ser cero o más.');
  }

  const minStock = Math.max(0, Math.round(Number(input.minStock) || 0));

  return {
    name,
    category: input.category?.trim() || null,
    variant: input.variant?.trim() || null,
    cost,
    price,
    stock,
    minStock,
  };
}

/**
 * Ajusta las existencias de los productos de una venta.
 * `direction = -1` descuenta (venta nueva), `+1` devuelve (edición o borrado).
 * Si un producto fue eliminado, se ignora: la línea histórica se conserva.
 */
async function adjustInventoryStock(
  lines: SaleLine[] | null | undefined,
  direction: 1 | -1,
): Promise<void> {
  if (!lines || lines.length === 0) {
    return;
  }

  const db = await getDb();
  const tx = db.transaction('inventory', 'readwrite');
  const now = new Date().toISOString();

  for (const line of lines) {
    if (!line?.itemId) {
      continue;
    }
    const item = await tx.store.get(line.itemId);
    if (!item) {
      continue;
    }
    await tx.store.put({
      ...item,
      stock: Math.round(item.stock + direction * line.quantity),
      updatedAt: now,
    });
  }

  await tx.done;
}

export async function loadLedger(): Promise<Ledger> {
  const db = await getDb();
  const [movements, payments, inventory] = await Promise.all([
    db.getAll('movements'),
    db.getAll('payments'),
    db.getAll('inventory'),
  ]);

  movements.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  payments.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.createdAt.localeCompare(b.createdAt));
  inventory.sort(
    (a, b) => a.name.localeCompare(b.name, 'es') || a.createdAt.localeCompare(b.createdAt),
  );

  return {
    movements: movements.map(normalizeMovement),
    payments: payments.map(normalizePayment),
    inventory: inventory.map(normalizeInventoryItem),
  };
}

async function getPaidTotalFor(movementId: string): Promise<number> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('payments', 'by-movementId', movementId);
  return normalizeAmount(rows.reduce((sum, p) => sum + normalizeAmount(p.amount), 0));
}

async function insertPaymentRecord(
  movementId: string,
  amount: number,
  paymentMethod: PaymentMethod,
  paidOn: DateKey,
): Promise<void> {
  const normalized = normalizeAmount(amount);
  if (normalized <= 0) {
    throw new Error('El abono debe ser mayor que cero.');
  }
  const db = await getDb();
  const record: Payment = {
    id: createId(),
    movementId,
    amount: normalized,
    paymentMethod: normalizePaymentMethod(paymentMethod) ?? 'cash',
    paidOn,
    createdAt: new Date().toISOString(),
  };
  await db.put('payments', record);
}

export async function createMovement(input: MovementInput): Promise<Movement> {
  const data = normalizeMovementInput(input);
  const now = new Date().toISOString();
  const movement: Movement = {
    id: createId(),
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getDb();
  await db.put('movements', movement);
  await adjustInventoryStock(data.items, -1);
  return movement;
}

async function writeMovementUpdate(
  db: Database,
  current: Movement,
  updated: Movement,
  data: ReturnType<typeof normalizeMovementInput>,
): Promise<void> {
  // Mantener coherencia de abonos (misma regla que la app móvil)
  if (data.type === 'expense' || current.type === 'expense') {
    // borrar abonos ligados y forzar pagado si es gasto
    const related = await db.getAllFromIndex('payments', 'by-movementId', updated.id);
    const tx = db.transaction(['movements', 'payments'], 'readwrite');
    await tx.objectStore('movements').put({
      ...updated,
      status: data.type === 'expense' ? 'paid' : updated.status,
    });
    for (const p of related) {
      await tx.objectStore('payments').delete(p.id);
    }
    await tx.done;
    return;
  }

  // venta -> venta
  const paid = await getPaidTotalFor(updated.id);

  if (data.status === 'pending') {
    if (current.status === 'paid' && paid > 0) {
      // corrección: estaba pagada, pasa a pendiente => eliminar abonos auto
      const related = await db.getAllFromIndex('payments', 'by-movementId', updated.id);
      const tx = db.transaction(['movements', 'payments'], 'readwrite');
      await tx.objectStore('movements').put(updated);
      for (const p of related) {
        await tx.objectStore('payments').delete(p.id);
      }
      await tx.done;
      return;
    }
    if (paid >= data.amount) {
      await db.put('movements', { ...updated, status: 'paid' });
      return;
    }
    await db.put('movements', updated);
    return;
  }

  // data.status === 'paid'
  const remaining = normalizeAmount(data.amount - paid);
  await db.put('movements', updated);
  if (paid > 0 && remaining > 0) {
    await insertPaymentRecord(updated.id, remaining, data.paymentMethod, todayKey());
  }
}

export async function updateMovement(id: string, input: MovementInput): Promise<void> {
  const db = await getDb();
  const current = await db.get('movements', id);
  if (!current) {
    throw new Error('Movimiento no encontrado.');
  }

  const data = normalizeMovementInput(input);
  const now = new Date().toISOString();
  const updated: Movement = {
    ...current,
    ...data,
    updatedAt: now,
  };

  await writeMovementUpdate(db, current, updated, data);

  // La venta anterior devuelve sus unidades y la nueva las descuenta.
  await adjustInventoryStock(current.items, 1);
  await adjustInventoryStock(data.items, -1);
}

export async function deleteMovement(id: string): Promise<void> {
  const db = await getDb();
  const current = await db.get('movements', id);
  const related = await db.getAllFromIndex('payments', 'by-movementId', id);
  const tx = db.transaction(['movements', 'payments'], 'readwrite');
  await tx.objectStore('movements').delete(id);
  for (const p of related) {
    await tx.objectStore('payments').delete(p.id);
  }
  await tx.done;
  await adjustInventoryStock(current?.items, 1);
}

export async function registerPayment(
  movementId: string,
  input: PaymentInput,
): Promise<void> {
  const db = await getDb();
  const movement = await db.get('movements', movementId);
  if (!movement) {
    throw new Error('Venta no encontrada.');
  }
  if (movement.type !== 'sale') {
    throw new Error('Solo las ventas pueden tener abonos.');
  }

  const paid = await getPaidTotalFor(movementId);
  const remaining = normalizeAmount(movement.amount - paid);
  if (remaining <= 0) {
    await db.put('movements', { ...movement, status: 'paid', updatedAt: new Date().toISOString() });
    return;
  }

  const applied = normalizeAmount(Math.min(input.amount, remaining));
  if (applied <= 0) {
    throw new Error('El abono debe ser mayor que cero.');
  }

  await insertPaymentRecord(
    movementId,
    applied,
    normalizePaymentMethod(input.paymentMethod) ?? 'cash',
    input.paidOn ?? todayKey(),
  );

  const newPaid = normalizeAmount(paid + applied);
  if (newPaid >= normalizeAmount(movement.amount)) {
    const fresh = await db.get('movements', movementId);
    if (fresh) {
      await db.put('movements', { ...fresh, status: 'paid', updatedAt: new Date().toISOString() });
    }
  }
}

export async function settleMovement(
  movementId: string,
  paymentMethod: PaymentMethod,
  paidOn: DateKey = todayKey(),
): Promise<void> {
  const db = await getDb();
  const movement = await db.get('movements', movementId);
  if (!movement) {
    throw new Error('Venta no encontrada.');
  }
  if (movement.type !== 'sale') {
    throw new Error('Solo las ventas se pueden cobrar.');
  }

  const paid = await getPaidTotalFor(movementId);
  const remaining = normalizeAmount(movement.amount - paid);

  if (remaining <= 0) {
    await db.put('movements', { ...movement, status: 'paid', updatedAt: new Date().toISOString() });
    return;
  }

  await insertPaymentRecord(movementId, remaining, paymentMethod, paidOn);
  const fresh = await db.get('movements', movementId);
  if (fresh) {
    await db.put('movements', { ...fresh, status: 'paid', updatedAt: new Date().toISOString() });
  }
}

/* ------------------------------- Inventario ------------------------------- */

export async function createInventoryItem(input: InventoryItemInput): Promise<InventoryItem> {
  const data = normalizeInventoryInput(input);
  const now = new Date().toISOString();
  const item: InventoryItem = {
    id: createId(),
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getDb();
  await db.put('inventory', item);
  return item;
}

export async function updateInventoryItem(
  id: string,
  input: InventoryItemInput,
): Promise<void> {
  const db = await getDb();
  const current = await db.get('inventory', id);
  if (!current) {
    throw new Error('Producto no encontrado.');
  }

  const data = normalizeInventoryInput(input);
  const updated: InventoryItem = {
    ...current,
    ...data,
    updatedAt: new Date().toISOString(),
  };
  await db.put('inventory', updated);
}

export async function deleteInventoryItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('inventory', id);
}

export async function replaceAllData(data: {
  movements: Movement[];
  payments: Payment[];
  /** Si viene undefined (respaldo viejo), el inventario actual no se toca. */
  inventory?: InventoryItem[] | null;
}): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['movements', 'payments', 'inventory'], 'readwrite');
  await tx.objectStore('movements').clear();
  await tx.objectStore('payments').clear();

  if (data.inventory) {
    await tx.objectStore('inventory').clear();
    for (const item of data.inventory) {
      await tx.objectStore('inventory').put(normalizeInventoryItem(item));
    }
  }

  for (const movement of data.movements) {
    await tx.objectStore('movements').put(normalizeMovement(movement));
  }
  for (const payment of data.payments) {
    await tx.objectStore('payments').put(normalizePayment(payment));
  }
  await tx.done;
}
