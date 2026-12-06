import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  isDateKey,
  PAYMENT_METHODS,
  type Movement,
  type MovementStatus,
  type MovementType,
  type Payment,
  type PaymentMethod,
} from '../core';
import { loadLedger, replaceAllData } from '../db/repository';

const FORMAT_VERSION = 1;

export interface BackupPayload {
  app: 'tonostore';
  formatVersion: number;
  exportedAt: string;
  movements: Movement[];
  payments: Payment[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && PAYMENT_METHODS.includes(value as PaymentMethod);
}

function isMovementType(value: unknown): value is MovementType {
  return value === 'sale' || value === 'expense';
}

function isMovementStatus(value: unknown): value is MovementStatus {
  return value === 'paid' || value === 'pending';
}

function parseMovement(value: unknown, index: number): Movement {
  if (!isRecord(value)) {
    throw new Error(`Movimiento #${index + 1}: formato inválido.`);
  }

  const amount = Number(value.amount);

  if (
    typeof value.id !== 'string' ||
    !isMovementType(value.type) ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    typeof value.concept !== 'string' ||
    !isPaymentMethod(value.paymentMethod) ||
    !isMovementStatus(value.status) ||
    !isDateKey(value.occurredOn) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error(`Movimiento #${index + 1}: datos incompletos o inválidos.`);
  }

  return {
    id: value.id,
    type: value.type,
    amount,
    concept: value.concept,
    paymentMethod: value.paymentMethod,
    status: value.status,
    customerName:
      typeof value.customerName === 'string' && value.customerName.trim()
        ? value.customerName
        : null,
    occurredOn: value.occurredOn,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parsePayment(value: unknown, index: number): Payment {
  if (!isRecord(value)) {
    throw new Error(`Abono #${index + 1}: formato inválido.`);
  }

  const amount = Number(value.amount);

  if (
    typeof value.id !== 'string' ||
    typeof value.movementId !== 'string' ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !isPaymentMethod(value.paymentMethod) ||
    !isDateKey(value.paidOn) ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error(`Abono #${index + 1}: datos incompletos o inválidos.`);
  }

  return {
    id: value.id,
    movementId: value.movementId,
    amount,
    paymentMethod: value.paymentMethod,
    paidOn: value.paidOn,
    createdAt: value.createdAt,
  };
}

/** Valida y normaliza el contenido de un respaldo .json. */
export function parseBackup(raw: string): BackupPayload {
  let data: unknown;

  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('El archivo seleccionado no es un JSON válido.');
  }

  if (!isRecord(data) || data.app !== 'tonostore') {
    throw new Error('El archivo no parece ser un respaldo de ToñoStore.');
  }

  if (data.formatVersion !== FORMAT_VERSION) {
    throw new Error(
      `Versión de respaldo no soportada (${String(data.formatVersion)}).`,
    );
  }

  if (!Array.isArray(data.movements) || !Array.isArray(data.payments)) {
    throw new Error('El respaldo no contiene movimientos o abonos válidos.');
  }

  const movements = data.movements.map(parseMovement);
  const payments = data.payments.map(parsePayment);
  const movementIds = new Set(movements.map((movement) => movement.id));

  for (const payment of payments) {
    if (!movementIds.has(payment.movementId)) {
      throw new Error('Hay abonos que apuntan a ventas inexistentes.');
    }
  }

  return {
    app: 'tonostore',
    formatVersion: FORMAT_VERSION,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    movements,
    payments,
  };
}

function timestampForFile(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

/** Escribe el respaldo en Documentos y abre el menú nativo para compartirlo. */
export async function exportBackup(
  db: SQLiteDatabase,
): Promise<{ uri: string; shared: boolean; movements: number; payments: number }> {
  const ledger = await loadLedger(db);
  const payload: BackupPayload = {
    app: 'tonostore',
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    movements: ledger.movements,
    payments: ledger.payments,
  };

  const file = new File(
    Paths.document,
    `tonostore-respaldo-${timestampForFile()}.json`,
  );
  file.create({ overwrite: true, intermediates: true });
  await file.write(JSON.stringify(payload, null, 2));

  const shared = await Sharing.isAvailableAsync();
  if (shared) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Respaldo de ToñoStore',
      UTI: 'public.json',
    });
  }

  return {
    uri: file.uri,
    shared,
    movements: ledger.movements.length,
    payments: ledger.payments.length,
  };
}

/** Abre el selector de archivos y devuelve el contenido del .json elegido. */
export async function pickBackupFile(): Promise<{
  name: string;
  payload: BackupPayload;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const file = new File(result.assets[0].uri);
  const payload = parseBackup(await file.text());

  return {
    name: result.assets[0].name ?? 'respaldo.json',
    payload,
  };
}

/** Reemplaza todos los datos locales con el respaldo validado. */
export async function importBackup(
  db: SQLiteDatabase,
  payload: BackupPayload,
): Promise<void> {
  await replaceAllData(db, {
    movements: payload.movements,
    payments: payload.payments,
  });
}
