import {
  isDateKey,
  normalizeAmount,
  normalizePaymentMethod,
  type InventoryItem,
  type Movement,
  type MovementStatus,
  type MovementType,
  type Payment,
  type PaymentMethod,
  type SaleLine,
} from '@core';
import { loadLedger, replaceAllData } from '../db/repository';
import { getMeta, META_LAST_BACKUP_AT, setMeta } from '../db/database';

/** Versión que se exporta. La 1 (sin inventario) todavía se puede importar. */
const FORMAT_VERSION = 2;
const SUPPORTED_FORMAT_VERSIONS = [1, 2];

export interface BackupPayload {
  app: 'tonostore';
  formatVersion: number;
  exportedAt: string;
  movements: Movement[];
  payments: Payment[];
  /** null cuando el archivo es viejo (v1) y no trae inventario. */
  inventory: InventoryItem[] | null;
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

function parseSaleLine(value: unknown, movementIndex: number, lineIndex: number): SaleLine {
  if (!isRecord(value)) {
    throw new Error(`Movimiento #${movementIndex + 1}, producto #${lineIndex + 1}: formato inválido.`);
  }

  const quantity = Math.round(Number(value.quantity));
  const unitPrice = normalizeAmount(Number(value.unitPrice));

  if (
    typeof value.itemId !== 'string' ||
    !value.itemId.trim() ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    unitPrice < 0
  ) {
    throw new Error(`Movimiento #${movementIndex + 1}, producto #${lineIndex + 1}: datos inválidos.`);
  }

  return {
    itemId: value.itemId,
    name: value.name.trim(),
    quantity,
    unitPrice,
  };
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

  const items = Array.isArray(value.items)
    ? value.items.map((line, lineIndex) => parseSaleLine(line, index, lineIndex))
    : null;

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
    items: items && items.length > 0 ? items : null,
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

function parseInventoryItem(value: unknown, index: number): InventoryItem {
  if (!isRecord(value)) {
    throw new Error(`Producto #${index + 1}: formato inválido.`);
  }

  const cost = normalizeAmount(Number(value.cost));
  const price = normalizeAmount(Number(value.price));
  const stock = normalizeAmount(Number(value.stock));
  const minStock = Math.max(0, normalizeAmount(Number(value.minStock)));

  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    price < 0 ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error(`Producto #${index + 1}: datos incompletos o inválidos.`);
  }

  return {
    id: value.id,
    name: value.name.trim(),
    category:
      typeof value.category === 'string' && value.category.trim()
        ? value.category.trim()
        : null,
    variant:
      typeof value.variant === 'string' && value.variant.trim()
        ? value.variant.trim()
        : null,
    cost: Math.max(0, cost),
    price: Math.max(0, price),
    stock,
    minStock,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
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

  const version = Number(data.formatVersion);
  if (!SUPPORTED_FORMAT_VERSIONS.includes(version)) {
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

  const inventory =
    version >= 2 && Array.isArray(data.inventory)
      ? data.inventory.map(parseInventoryItem)
      : null;

  return {
    app: 'tonostore',
    formatVersion: FORMAT_VERSION,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    movements,
    payments,
    inventory,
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
    inventory: ledger.inventory,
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

export interface ExportResult {
  result: ShareResult;
  filename: string;
  movements: number;
  payments: number;
  inventory: number;
}

/**
 * Exporta el respaldo y lo comparte con el menú nativo del iPhone cuando
 * está disponible (Archivos / iCloud Drive / WhatsApp). Si no, descarga.
 */
export async function exportBackup(): Promise<ExportResult> {
  const payload = await createBackupPayload();
  const filename = buildBackupFilename();
  const json = JSON.stringify(payload, null, 2);
  const file = new File([json], filename, { type: 'application/json' });
  const counts = {
    filename,
    movements: payload.movements.length,
    payments: payload.payments.length,
    inventory: payload.inventory?.length ?? 0,
  };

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
      return { result: 'shared', ...counts };
    } catch (err) {
      // El usuario canceló el share sheet: no descargamos para no duplicar.
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { result: 'cancelled', ...counts };
      }
      // Otro error (p. ej. share de archivos no soportado en este contexto): fallback.
    }
  }

  downloadBlob(new Blob([json], { type: 'application/json' }), filename);
  await setMeta(META_LAST_BACKUP_AT, new Date().toISOString());
  return { result: 'downloaded', ...counts };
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
  await replaceAllData({
    movements: payload.movements,
    payments: payload.payments,
    inventory: payload.inventory ?? undefined,
  });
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
