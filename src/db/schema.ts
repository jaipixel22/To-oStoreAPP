import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'tonostore.db';
export const DATABASE_VERSION = 1;

/**
 * Crea/actualiza el esquema. Se ejecuta una sola vez al abrir la base
 * (SQLiteProvider → onInit) y usa `user_version` para futuras migraciones.
 */
export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = result?.user_version ?? 0;

  if (version < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS movements (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('sale', 'expense')),
        amount REAL NOT NULL CHECK (amount > 0),
        concept TEXT NOT NULL,
        payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'mobile', 'card', 'transfer')),
        status TEXT NOT NULL CHECK (status IN ('paid', 'pending')),
        customer_name TEXT,
        occurred_on TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY NOT NULL,
        movement_id TEXT NOT NULL,
        amount REAL NOT NULL CHECK (amount > 0),
        payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'mobile', 'card', 'transfer')),
        paid_on TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (movement_id) REFERENCES movements (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_movements_occurred_on ON movements (occurred_on);
      CREATE INDEX IF NOT EXISTS idx_movements_status ON movements (status);
      CREATE INDEX IF NOT EXISTS idx_payments_movement_id ON payments (movement_id);
      CREATE INDEX IF NOT EXISTS idx_payments_paid_on ON payments (paid_on);
    `);

    version = 1;
  }

  await db.execAsync(`PRAGMA user_version = ${version}`);
}
