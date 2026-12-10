import {
  normalizeAmount,
  normalizePaymentMethod,
  todayKey,
  type DateKey,
  type Movement,
  type MovementStatus,
  type MovementType,
  type Payment,
  type PaymentMethod,
} from '@core';
import { getDb } from './database';

export interface Ledger {
  movements: Movement[];
  payments: Payment[];
}

export interface MovementInput {
  type: MovementType;
  amount: number;
  concept: string;
  paymentMethod: PaymentMethod;
  status: MovementStatus;
  customerName?: string | null;
  occurredOn?: DateKey;
}

export interface PaymentInput {
  amount: number;
  paymentMethod: PaymentMethod;
  paidOn?: DateKey;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeMovementInput(input: MovementInput): {
  type: MovementType;
  amount: number;
  concept: string;
  paymentMethod: PaymentMethod;
  status: MovementStatus;
  customerName: string | null;
  occurredOn: DateKey;
} {
  const amount = normalizeAmount(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('El monto debe ser mayor que cero.');
  }

  const concept = input.concept.trim();
  if (!concept) {
    throw new Error('Escribe un concepto para el movimiento.');
  }

  const type = input.type;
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
    occurredOn: input.occurredOn ?? todayKey(),
  };
}

function normalizeMovement(raw: Movement): Movement {
  return {
    ...raw,
    amount: normalizeAmount(raw.amount),
    paymentMethod: normalizePaymentMethod(raw.paymentMethod) ?? 'cash',
    customerName: raw.customerName?.trim() || null,
  };
}

function normalizePayment(raw: Payment): Payment {
  return {
    ...raw,
    amount: normalizeAmount(raw.amount),
    paymentMethod: normalizePaymentMethod(raw.paymentMethod) ?? 'cash',
  };
}

export async function loadLedger(): Promise<Ledger> {
  const db = await getDb();
  const [movements, payments] = await Promise.all([
    db.getAll('movements'),
    db.getAll('payments'),
  ]);

  movements.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  payments.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.createdAt.localeCompare(b.createdAt));

  return {
    movements: movements.map(normalizeMovement),
    payments: payments.map(normalizePayment),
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
  return movement;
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

  // Mantener coherencia de abonos (misma regla que la app móvil)
  if (data.type === 'expense' || current.type === 'expense') {
    // borrar abonos ligados y forzar pagado si es gasto
    const related = await db.getAllFromIndex('payments', 'by-movementId', id);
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
  const paid = await getPaidTotalFor(id);

  if (data.status === 'pending') {
    if (current.status === 'paid' && paid > 0) {
      // corrección: estaba pagada, pasa a pendiente => eliminar abonos auto
      const related = await db.getAllFromIndex('payments', 'by-movementId', id);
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
    await insertPaymentRecord(id, remaining, data.paymentMethod, todayKey());
  }
}

export async function deleteMovement(id: string): Promise<void> {
  const db = await getDb();
  const related = await db.getAllFromIndex('payments', 'by-movementId', id);
  const tx = db.transaction(['movements', 'payments'], 'readwrite');
  await tx.objectStore('movements').delete(id);
  for (const p of related) {
    await tx.objectStore('payments').delete(p.id);
  }
  await tx.done;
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

export async function replaceAllData(data: {
  movements: Movement[];
  payments: Payment[];
}): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['movements', 'payments'], 'readwrite');
  await tx.objectStore('movements').clear();
  await tx.objectStore('payments').clear();
  for (const movement of data.movements) {
    await tx.objectStore('movements').put(normalizeMovement(movement));
  }
  for (const payment of data.payments) {
    await tx.objectStore('payments').put(normalizePayment(payment));
  }
  await tx.done;
}
