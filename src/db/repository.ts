import type { SQLiteDatabase } from 'expo-sqlite';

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
} from '../core';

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

interface MovementRow {
  id: string;
  type: string;
  amount: number;
  concept: string;
  payment_method: string;
  status: string;
  customer_name: string | null;
  occurred_on: string;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
  id: string;
  movement_id: string;
  amount: number;
  payment_method: string;
  paid_on: string;
  created_at: string;
}

function createId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function mapMovement(row: MovementRow): Movement {
  return {
    id: row.id,
    type: row.type as MovementType,
    amount: normalizeAmount(row.amount),
    concept: row.concept,
    paymentMethod: normalizePaymentMethod(row.payment_method) ?? 'cash',
    status: row.status as MovementStatus,
    customerName: row.customer_name,
    occurredOn: row.occurred_on,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    movementId: row.movement_id,
    amount: normalizeAmount(row.amount),
    paymentMethod: normalizePaymentMethod(row.payment_method) ?? 'cash',
    paidOn: row.paid_on,
    createdAt: row.created_at,
  };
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
  const customerName =
    status === 'pending' ? input.customerName?.trim() || null : null;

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

export async function loadLedger(db: SQLiteDatabase): Promise<Ledger> {
  const [movementRows, paymentRows] = await Promise.all([
    db.getAllAsync<MovementRow>('SELECT * FROM movements ORDER BY created_at DESC'),
    db.getAllAsync<PaymentRow>('SELECT * FROM payments ORDER BY paid_on ASC, created_at ASC'),
  ]);

  return {
    movements: movementRows.map(mapMovement),
    payments: paymentRows.map(mapPayment),
  };
}

async function getMovementRow(
  db: SQLiteDatabase,
  id: string,
): Promise<MovementRow | null> {
  return db.getFirstAsync<MovementRow>('SELECT * FROM movements WHERE id = ?', id);
}

async function getPaidTotal(db: SQLiteDatabase, movementId: string): Promise<number> {
  const row = await db.getFirstAsync<{ total: number | null }>(
    'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE movement_id = ?',
    movementId,
  );

  return normalizeAmount(row?.total ?? 0);
}

async function insertPaymentRow(
  db: SQLiteDatabase,
  movementId: string,
  amount: number,
  paymentMethod: PaymentMethod,
  paidOn: DateKey,
): Promise<void> {
  const normalized = normalizeAmount(amount);
  if (normalized <= 0) {
    throw new Error('El abono debe ser mayor que cero.');
  }

  await db.runAsync(
    `INSERT INTO payments (id, movement_id, amount, payment_method, paid_on, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    createId(),
    movementId,
    normalized,
    paymentMethod,
    paidOn,
    new Date().toISOString(),
  );
}

export async function createMovement(
  db: SQLiteDatabase,
  input: MovementInput,
): Promise<Movement> {
  const data = normalizeMovementInput(input);
  const now = new Date().toISOString();
  const movement: Movement = {
    id: createId(),
    ...data,
    createdAt: now,
    updatedAt: now,
  };

  await db.runAsync(
    `INSERT INTO movements
      (id, type, amount, concept, payment_method, status, customer_name, occurred_on, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    movement.id,
    movement.type,
    movement.amount,
    movement.concept,
    movement.paymentMethod,
    movement.status,
    movement.customerName,
    movement.occurredOn,
    movement.createdAt,
    movement.updatedAt,
  );

  return movement;
}

/**
 * Edita un movimiento y mantiene coherentes los abonos:
 * - Pasar de pagado a pendiente elimina los abonos (corrección de error).
 * - Pasar de pendiente a pagado registra el saldo restante como cobrado hoy.
 * - Un gasto siempre queda pagado y sin abonos.
 */
export async function updateMovement(
  db: SQLiteDatabase,
  id: string,
  input: MovementInput,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const current = await getMovementRow(db, id);
    if (!current) {
      throw new Error('Movimiento no encontrado.');
    }

    const data = normalizeMovementInput(input);
    const now = new Date().toISOString();

    await db.runAsync(
      `UPDATE movements
       SET type = ?, amount = ?, concept = ?, payment_method = ?, status = ?,
           customer_name = ?, occurred_on = ?, updated_at = ?
       WHERE id = ?`,
      data.type,
      data.amount,
      data.concept,
      data.paymentMethod,
      data.status,
      data.customerName,
      data.occurredOn,
      now,
      id,
    );

    if (data.type === 'expense' || current.type === 'expense') {
      await db.runAsync('DELETE FROM payments WHERE movement_id = ?', id);
      if (data.type === 'expense' && data.status !== 'paid') {
        await db.runAsync('UPDATE movements SET status = ? WHERE id = ?', 'paid', id);
      }
      return;
    }

    const paid = await getPaidTotal(db, id);

    if (data.status === 'pending') {
      if (current.status === 'paid' && paid > 0) {
        await db.runAsync('DELETE FROM payments WHERE movement_id = ?', id);
      } else if (paid >= data.amount) {
        await db.runAsync(
          'UPDATE movements SET status = ? WHERE id = ?',
          'paid',
          id,
        );
      }
      return;
    }

    const remaining = normalizeAmount(data.amount - paid);
    if (paid > 0 && remaining > 0) {
      await insertPaymentRow(db, id, remaining, data.paymentMethod, todayKey());
    }
  });
}

export async function deleteMovement(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM movements WHERE id = ?', id);
}

async function applyPayment(
  db: SQLiteDatabase,
  movement: MovementRow,
  amount: number,
  paymentMethod: PaymentMethod,
  paidOn: DateKey,
): Promise<void> {
  if (movement.type !== 'sale') {
    throw new Error('Solo las ventas pueden tener abonos.');
  }

  const paid = await getPaidTotal(db, movement.id);
  const remaining = normalizeAmount(movement.amount - paid);

  if (remaining <= 0) {
    await db.runAsync('UPDATE movements SET status = ? WHERE id = ?', 'paid', movement.id);
    return;
  }

  const applied = normalizeAmount(Math.min(amount, remaining));
  if (applied <= 0) {
    throw new Error('El abono debe ser mayor que cero.');
  }

  await insertPaymentRow(db, movement.id, applied, paymentMethod, paidOn);

  if (normalizeAmount(paid + applied) >= normalizeAmount(movement.amount)) {
    await db.runAsync(
      'UPDATE movements SET status = ?, updated_at = ? WHERE id = ?',
      'paid',
      new Date().toISOString(),
      movement.id,
    );
  }
}

/** Registra un abono parcial (se recorta al saldo restante). */
export async function registerPayment(
  db: SQLiteDatabase,
  movementId: string,
  input: PaymentInput,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const movement = await getMovementRow(db, movementId);
    if (!movement) {
      throw new Error('Venta no encontrada.');
    }

    await applyPayment(
      db,
      movement,
      input.amount,
      input.paymentMethod,
      input.paidOn ?? todayKey(),
    );
  });
}

/** Cobra todo el saldo restante de una venta pendiente. */
export async function settleMovement(
  db: SQLiteDatabase,
  movementId: string,
  paymentMethod: PaymentMethod,
  paidOn: DateKey = todayKey(),
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const movement = await getMovementRow(db, movementId);
    if (!movement) {
      throw new Error('Venta no encontrada.');
    }

    const paid = await getPaidTotal(db, movementId);
    const remaining = normalizeAmount(movement.amount - paid);

    if (remaining <= 0) {
      await db.runAsync(
        'UPDATE movements SET status = ?, updated_at = ? WHERE id = ?',
        'paid',
        new Date().toISOString(),
        movementId,
      );
      return;
    }

    await applyPayment(db, movement, remaining, paymentMethod, paidOn);
  });
}

export interface StoredLedger {
  movements: Movement[];
  payments: Payment[];
}

/** Reemplaza toda la base (usado al importar un respaldo). */
export async function replaceAllData(
  db: SQLiteDatabase,
  data: StoredLedger,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM payments');
    await db.runAsync('DELETE FROM movements');

    for (const movement of data.movements) {
      await db.runAsync(
        `INSERT INTO movements
          (id, type, amount, concept, payment_method, status, customer_name, occurred_on, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        movement.id,
        movement.type,
        normalizeAmount(movement.amount),
        movement.concept,
        normalizePaymentMethod(movement.paymentMethod) ?? 'cash',
        movement.status,
        movement.customerName,
        movement.occurredOn,
        movement.createdAt,
        movement.updatedAt,
      );
    }

    for (const payment of data.payments) {
      await db.runAsync(
        `INSERT INTO payments (id, movement_id, amount, payment_method, paid_on, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        payment.id,
        payment.movementId,
        normalizeAmount(payment.amount),
        normalizePaymentMethod(payment.paymentMethod) ?? 'cash',
        payment.paidOn,
        payment.createdAt,
      );
    }
  });
}
