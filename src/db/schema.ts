import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'tonostore.db';
export const DATABASE_VERSION = 2;

/** Métodos válidos en la base, incluidos los legados para no perder datos. */
const PAYMENT_METHODS_SQL =
  "'cash', 'nequi', 'daviplata', 'transfer', 'card', 'mobile'";

/**
 * Esquema actual (versión 2): montos en pesos enteros y métodos de pago
 * de Colombia. `mobile` se conserva para leer registros antiguos.
 */
const CREATE_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS movements (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sale', 'expense')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    concept TEXT NOT NULL,
    payment_method TEXT NOT NULL CHECK (payment_method IN (${PAYMENT_METHODS_SQL})),
    status TEXT NOT NULL CHECK (status IN ('paid', 'pending')),
    customer_name TEXT,
    occurred_on TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY NOT NULL,
    movement_id TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN (${PAYMENT_METHODS_SQL})),
    paid_on TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (movement_id) REFERENCES movements (id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_movements_occurred_on ON movements (occurred_on);
  CREATE INDEX IF NOT EXISTS idx_movements_status ON movements (status);
  CREATE INDEX IF NOT EXISTS idx_payments_movement_id ON payments (movement_id);
  CREATE INDEX IF NOT EXISTS idx_payments_paid_on ON payments (paid_on);
`;

const DROP_INDEXES_SQL = `
  DROP INDEX IF EXISTS idx_movements_occurred_on;
  DROP INDEX IF EXISTS idx_movements_status;
  DROP INDEX IF EXISTS idx_payments_movement_id;
  DROP INDEX IF EXISTS idx_payments_paid_on;
`;

/**
 * Migración 1 → 2:
 * - Reemplaza los CHECK de métodos de pago para aceptar Nequi/Daviplata.
 * - Convierte los montos a pesos enteros (COP).
 * - Conserva todos los movimientos y abonos existentes.
 */
async function migrateToVersion2(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = OFF');

  try {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE movements RENAME TO movements_v1;
        ALTER TABLE payments RENAME TO payments_v1;
      `);

      // Los índices siguen ligados a las tablas renombradas; se recrean abajo.
      await db.execAsync(DROP_INDEXES_SQL);
      await db.execAsync(CREATE_TABLES_SQL);

      await db.execAsync(`
        INSERT INTO movements
          (id, type, amount, concept, payment_method, status, customer_name, occurred_on, created_at, updated_at)
        SELECT
          id,
          type,
          CAST(ROUND(amount) AS INTEGER),
          concept,
          CASE
            WHEN payment_method IN (${PAYMENT_METHODS_SQL}) THEN payment_method
            ELSE 'cash'
          END,
          status,
          customer_name,
          occurred_on,
          created_at,
          updated_at
        FROM movements_v1;

        INSERT INTO payments
          (id, movement_id, amount, payment_method, paid_on, created_at)
        SELECT
          id,
          movement_id,
          CAST(ROUND(amount) AS INTEGER),
          CASE
            WHEN payment_method IN (${PAYMENT_METHODS_SQL}) THEN payment_method
            ELSE 'cash'
          END,
          paid_on,
          created_at
        FROM payments_v1;

        DROP TABLE payments_v1;
        DROP TABLE movements_v1;
      `);
    });
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON');
  }
}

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
    await db.execAsync(CREATE_TABLES_SQL);
    version = 2;
  }

  if (version < 2) {
    await migrateToVersion2(db);
    version = 2;
  }

  await db.execAsync(`PRAGMA user_version = ${version}`);
}
