import { useCallback, useEffect, useState } from 'react';
import type { DateKey, PaymentMethod } from '@core';
import {
  createInventoryItem as dbCreateInventoryItem,
  createMovement as dbCreateMovement,
  deleteInventoryItem as dbDeleteInventoryItem,
  deleteMovement as dbDeleteMovement,
  loadLedger,
  registerPayment as dbRegisterPayment,
  settleMovement as dbSettleMovement,
  updateInventoryItem as dbUpdateInventoryItem,
  updateMovement as dbUpdateMovement,
  type InventoryItemInput,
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
  createInventoryItem: (input: InventoryItemInput) => Promise<void>;
  updateInventoryItem: (id: string, input: InventoryItemInput) => Promise<void>;
  deleteInventoryItem: (id: string) => Promise<void>;
}

export function useLedger(): LedgerState {
  const [ledger, setLedger] = useState<Ledger>({ movements: [], payments: [], inventory: [] });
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
  const createInventoryItem = useCallback(async (input: InventoryItemInput) => { await run(() => dbCreateInventoryItem(input)); }, [run]);
  const updateInventoryItem = useCallback(async (id: string, input: InventoryItemInput) => { await run(() => dbUpdateInventoryItem(id, input)); }, [run]);
  const deleteInventoryItem = useCallback(async (id: string) => { await run(() => dbDeleteInventoryItem(id)); }, [run]);

  return {
    ...ledger,
    loading,
    error,
    refresh,
    createMovement,
    updateMovement,
    deleteMovement,
    registerPayment,
    settleMovement,
    createInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
  };
}
