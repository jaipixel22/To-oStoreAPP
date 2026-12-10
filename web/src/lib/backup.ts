import {
  isDateKey,
  normalizeAmount,
  normalizePaymentMethod,
  type Movement,
  type MovementStatus,
  type MovementType,
  type Payment,
  type PaymentMethod,
} from '@core';
import { loadLedger, replaceAllData } from '../db/repository';
import { getMeta, META_LAST_BACKUP_AT, setMeta } from '../db/database';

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

  const amount = normalizeAmount(Number(value.amount));
  const paymentMethod = normalizePaymentMethod(value.paymentMethod);

  if (
    typeof value.id !== 'string' ||
    !isMovementType(value.type) ||
    amount <= 0 ||
    typeof value.concept !== 'string' ||
    !paymentMethod ||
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
    paymentMethod: paymentMethod as PaymentMethod,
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

  const amount = normalizeAmount(Number(value.amount));
  const paymentMethod = normalizePaymentMethod(value.paymentMethod);

  if (
    typeof value.id !== 'string' ||
    typeof value.movementId !== 'string' ||
    amount <= 0 ||
    !paymentMethod ||
    !isDateKey(value.paidOn) ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error(`Abono #${index + 1}: datos incompletos o inválidos.`);
  }

  return {
    id: value.id,
    movementId: value.movementId,
    amount,
    paymentMethod,
    paidOn: value.paidOn,
    createdAt: value.createdAt,
  };
}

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
    throw new Error(`Versión de respaldo no soportada (${String(data.formatVersion)}).`);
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
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function buildBackupFilename(): string {
  return `tonostore-respaldo-${timestampForFile()}.json`;
}

export async function createBackupPayload(): Promise<BackupPayload> {
  const ledger = await loadLedger();
  return {
    app: 'tonostore',
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    movements: ledger.movements,
    payments: ledger.payments,
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Exporta el respaldo y lo comparte con el menú nativo del iPhone cuando
 * está disponible (Archivos / iCloud Drive / WhatsApp). Si no, descarga.
 */
export async function exportBackup(): Promise<{
  result: ShareResult;
  filename: string;
  movements: number;
  payments: number;
}> {
  const payload = await createBackupPayload();
  const filename = buildBackupFilename();
  const json = JSON.stringify(payload, null, 2);
  const file = new File([json], filename, { type: 'application/json' });

  // Web Share API con archivos (Safari iOS 15+ / PWA)
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData & { files?: File[] }) => boolean;
  };
  const shareData = {
    files: [file],
    title: 'Respaldo ToñoStore',
    text: 'Copia de seguridad de la libreta ToñoStore (.json).',
  };

  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare(shareData))) {
    try {
      await nav.share(shareData);
      await setMeta(META_LAST_BACKUP_AT, new Date().toISOString());
      return { result: 'shared', filename, movements: payload.movements.length, payments: payload.payments.length };
    } catch (err) {
      // El usuario canceló el share sheet: no descargamos para no duplicar.
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { result: 'cancelled', filename, movements: payload.movements.length, payments: payload.payments.length };
      }
      // Otro error (p. ej. share de archivos no soportado en este contexto): fallback.
    }
  }

  downloadBlob(new Blob([json], { type: 'application/json' }), filename);
  await setMeta(META_LAST_BACKUP_AT, new Date().toISOString());
  return { result: 'downloaded', filename, movements: payload.movements.length, payments: payload.payments.length };
}

export async function pickBackupFile(): Promise<{ name: string; payload: BackupPayload } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';

    const cleanup = () => {
      window.removeEventListener('focus', onFocus);
      input.removeEventListener('change', onChange);
    };

    const onChange = async () => {
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve(null);
        return;
      }
      try {
        const text = await file.text();
        const payload = parseBackup(text);
        resolve({ name: file.name, payload });
      } catch (err) {
        reject(err);
      }
    };

    // Safari/iOS no siempre dispara 'cancel'; al volver el foco sin archivo, resolvemos null.
    const onFocus = () => {
      setTimeout(() => {
        if (!input.files || input.files.length === 0) {
          cleanup();
          resolve(null);
        }
      }, 300);
    };

    input.addEventListener('change', onChange);
    window.addEventListener('focus', onFocus, { once: true });
    input.click();
  });
}

export async function importBackup(payload: BackupPayload): Promise<void> {
  await replaceAllData({ movements: payload.movements, payments: payload.payments });
}

export async function getLastBackupAt(): Promise<Date | null> {
  const raw = await getMeta(META_LAST_BACKUP_AT);
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function daysSince(date: Date | null): number | null {
  if (!date) return null;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.floor((Date.now() - date.getTime()) / MS_PER_DAY);
}
