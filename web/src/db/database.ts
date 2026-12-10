import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { InventoryItem, Movement, Payment } from '@core';

export const DB_NAME = 'tonostore-web';
export const DB_VERSION = 2;

interface ToñoStoreDB extends DBSchema {
  movements: {
    key: string;
    value: Movement;
    indexes: {
      'by-occurredOn': string;
      'by-createdAt': string;
      'by-status': string;
    };
  };
  payments: {
    key: string;
    value: Payment;
    indexes: {
      'by-movementId': string;
      'by-paidOn': string;
      'by-createdAt': string;
    };
  };
  inventory: {
    key: string;
    value: InventoryItem;
    indexes: {
      'by-name': string;
      'by-updatedAt': string;
    };
  };
  meta: {
    key: string;
    value: string;
  };
}

let dbPromise: Promise<IDBPDatabase<ToñoStoreDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<ToñoStoreDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ToñoStoreDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('movements')) {
          const store = db.createObjectStore('movements', { keyPath: 'id' });
          store.createIndex('by-occurredOn', 'occurredOn');
          store.createIndex('by-createdAt', 'createdAt');
          store.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('payments')) {
          const store = db.createObjectStore('payments', { keyPath: 'id' });
          store.createIndex('by-movementId', 'movementId');
          store.createIndex('by-paidOn', 'paidOn');
          store.createIndex('by-createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('inventory')) {
          const store = db.createObjectStore('inventory', { keyPath: 'id' });
          store.createIndex('by-name', 'name');
          store.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
  }
  return dbPromise;
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const value = await db.get('meta', key);
  return typeof value === 'string' ? value : null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', value, key);
}

export const META_LAST_BACKUP_AT = 'last_backup_at';
