import { useCallback, useEffect, useState } from 'react';
import type { DateKey, PaymentMethod } from '@core';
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

export interface LedgerState extends Ledger {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createMovement: (input: MovementInput) => Promise<void>;
  updateMovement: (id: string, input: MovementInput) => Promise<void>;
  deleteMovement: (id: string) => Promise<void>;
  registerPayment: (id: string, input: PaymentInput) => Promise<void>;
  settleMovement: (id: string, paymentMethod: PaymentMethod, paidOn?: DateKey) => Promise<void>;
}

export function useLedger(): LedgerState {
  const [ledger, setLedger] = useState<Ledger>({ movements: [], payments: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await loadLedger();
      setLedger(data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer la base de datos local.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      await action();
      await refresh();
    },
    [refresh],
  );

  const createMovement = useCallback(async (input: MovementInput) => { await run(() => dbCreateMovement(input)); }, [run]);
  const updateMovement = useCallback(async (id: string, input: MovementInput) => { await run(() => dbUpdateMovement(id, input)); }, [run]);
  const deleteMovement = useCallback(async (id: string) => { await run(() => dbDeleteMovement(id)); }, [run]);
  const registerPayment = useCallback(async (id: string, input: PaymentInput) => { await run(() => dbRegisterPayment(id, input)); }, [run]);
  const settleMovement = useCallback(async (id: string, paymentMethod: PaymentMethod, paidOn?: DateKey) => { await run(() => dbSettleMovement(id, paymentMethod, paidOn)); }, [run]);

  return { ...ledger, loading, error, refresh, createMovement, updateMovement, deleteMovement, registerPayment, settleMovement };
}
