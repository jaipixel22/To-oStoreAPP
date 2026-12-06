import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { DateKey, PaymentMethod } from '../core';
import {
  createMovement as dbCreateMovement,
  deleteMovement as dbDeleteMovement,
  loadLedger,
  registerPayment as dbRegisterPayment,
  settleMovement as dbSettleMovement,
  updateMovement as dbUpdateMovement,
  type Ledger,
  type MovementInput,
  type PaymentInput,
} from '../db/repository';

interface LedgerContextValue extends Ledger {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createMovement: (input: MovementInput) => Promise<void>;
  updateMovement: (id: string, input: MovementInput) => Promise<void>;
  deleteMovement: (id: string) => Promise<void>;
  registerPayment: (id: string, input: PaymentInput) => Promise<void>;
  settleMovement: (id: string, paymentMethod: PaymentMethod, paidOn?: DateKey) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [ledger, setLedger] = useState<Ledger>({ movements: [], payments: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await loadLedger(db);
      setLedger(data);
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'No se pudo leer la base de datos local.',
      );
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    // Carga inicial desde SQLite. Los setState ocurren después del await,
    // por lo que la regla de "setState síncrono en efecto" no aplica aquí.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      await action();
      await refresh();
    },
    [refresh],
  );

  const createMovement = useCallback(
    async (input: MovementInput) => {
      await run(() => dbCreateMovement(db, input));
    },
    [db, run],
  );

  const updateMovement = useCallback(
    async (id: string, input: MovementInput) => {
      await run(() => dbUpdateMovement(db, id, input));
    },
    [db, run],
  );

  const deleteMovement = useCallback(
    async (id: string) => {
      await run(() => dbDeleteMovement(db, id));
    },
    [db, run],
  );

  const registerPayment = useCallback(
    async (id: string, input: PaymentInput) => {
      await run(() => dbRegisterPayment(db, id, input));
    },
    [db, run],
  );

  const settleMovement = useCallback(
    async (id: string, paymentMethod: PaymentMethod, paidOn?: DateKey) => {
      await run(() => dbSettleMovement(db, id, paymentMethod, paidOn));
    },
    [db, run],
  );

  const value = useMemo<LedgerContextValue>(
    () => ({
      ...ledger,
      loading,
      error,
      refresh,
      createMovement,
      updateMovement,
      deleteMovement,
      registerPayment,
      settleMovement,
    }),
    [
      ledger,
      loading,
      error,
      refresh,
      createMovement,
      updateMovement,
      deleteMovement,
      registerPayment,
      settleMovement,
    ],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const context = useContext(LedgerContext);

  if (!context) {
    throw new Error('useLedger debe usarse dentro de <LedgerProvider>.');
  }

  return context;
}
