import { ALL_PAYMENT_METHODS } from './constants';
import { isWithinRange } from './dates';
import { normalizeAmount, sumAmounts } from './money';
import type {
  DateKey,
  DateRange,
  IncomeEvent,
  MethodTotal,
  Movement,
  OutstandingSummary,
  Payment,
  RangeSummary,
  SaleBalance,
} from './types';

function groupPaymentsByMovement(payments: Payment[]): Map<string, Payment[]> {
  const grouped = new Map<string, Payment[]>();

  for (const payment of payments) {
    const list = grouped.get(payment.movementId);
    if (list) {
      list.push(payment);
    } else {
      grouped.set(payment.movementId, [payment]);
    }
  }

  for (const list of grouped.values()) {
    list.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.createdAt.localeCompare(b.createdAt));
  }

  return grouped;
}

function balanceFor(
  movement: Movement,
  relatedPayments: Payment[] | undefined,
): SaleBalance {
  const paymentsTotal = sumAmounts((relatedPayments ?? []).map((payment) => payment.amount));

  const paid = normalizeAmount(
    Math.min(
      movement.amount,
      paymentsTotal > 0 ? paymentsTotal : movement.status === 'paid' ? movement.amount : 0,
    ),
  );

  return {
    movement,
    paid,
    remaining: normalizeAmount(Math.max(0, movement.amount - paid)),
  };
}

/** Saldo pagado/pendiente de una venta concreta. */
export function getSaleBalance(movement: Movement, payments: Payment[]): SaleBalance {
  return balanceFor(
    movement,
    payments.filter((payment) => payment.movementId === movement.id),
  );
}

/** Saldos de todas las ventas, indexando los abonos una sola vez. */
export function getSaleBalances(movements: Movement[], payments: Payment[]): SaleBalance[] {
  const grouped = groupPaymentsByMovement(payments);

  return movements
    .filter((movement) => movement.type === 'sale')
    .map((movement) => balanceFor(movement, grouped.get(movement.id)));
}

/**
 * Eventos de dinero que entró por ventas:
 * - Venta pagada sin abonos → cobrada completa el día en que se anotó.
 * - Venta pendiente → cada abono cuenta en el día en que se recibió.
 */
export function getIncomeEvents(movements: Movement[], payments: Payment[]): IncomeEvent[] {
  const grouped = groupPaymentsByMovement(payments);
  const events: IncomeEvent[] = [];

  for (const movement of movements) {
    if (movement.type !== 'sale') {
      continue;
    }

    const related = grouped.get(movement.id) ?? [];

    if (related.length === 0) {
      if (movement.status === 'paid') {
        events.push({
          movementId: movement.id,
          date: movement.occurredOn,
          amount: movement.amount,
          method: movement.paymentMethod,
          source: 'sale',
        });
      }
      continue;
    }

    let remaining = movement.amount;

    for (const payment of related) {
      if (remaining <= 0) {
        break;
      }

      const amount = normalizeAmount(Math.min(payment.amount, remaining));
      if (amount <= 0) {
        continue;
      }

      events.push({
        movementId: movement.id,
        date: payment.paidOn,
        amount,
        method: payment.paymentMethod,
        source: 'payment',
      });

      remaining = normalizeAmount(remaining - amount);
    }
  }

  return events;
}

/** Gastos que restan del balance: solo los marcados como pagados. */
export function getExpenseEvents(movements: Movement[]): IncomeEvent[] {
  return movements
    .filter((movement) => movement.type === 'expense' && movement.status === 'paid')
    .map((movement) => ({
      movementId: movement.id,
      date: movement.occurredOn,
      amount: movement.amount,
      method: movement.paymentMethod,
      source: 'sale' as const,
    }));
}

function emptyTotals(): MethodTotal[] {
  return ALL_PAYMENT_METHODS.map((method) => ({ method, amount: 0 }));
}

/**
 * Resumen de un rango inclusivo de fechas.
 * Es la base del cierre diario y del cuadre semanal.
 */
export function summarizeRange(
  movements: Movement[],
  payments: Payment[],
  range: DateRange,
): RangeSummary {
  const income = getIncomeEvents(movements, payments).filter((event) =>
    isWithinRange(event.date, range),
  );
  const expenses = getExpenseEvents(movements).filter((event) =>
    isWithinRange(event.date, range),
  );

  const collected = sumAmounts(income.map((event) => event.amount));
  const fromSales = sumAmounts(
    income.filter((event) => event.source === 'sale').map((event) => event.amount),
  );
  const fromPayments = normalizeAmount(collected - fromSales);
  const totalExpenses = sumAmounts(expenses.map((event) => event.amount));

  const salesInRange = getSaleBalances(movements, payments).filter((balance) =>
    isWithinRange(balance.movement.occurredOn, range),
  );
  const pendingSales = salesInRange.filter((balance) => balance.remaining > 0);
  const pending = sumAmounts(pendingSales.map((balance) => balance.remaining));

  const byMethod = emptyTotals();
  for (const event of income) {
    const entry = byMethod.find((item) => item.method === event.method);
    if (entry) {
      entry.amount = normalizeAmount(entry.amount + event.amount);
    }
  }

  return {
    start: range.start,
    end: range.end,
    collected,
    fromSales,
    fromPayments,
    pending,
    pendingCount: pendingSales.length,
    expenses: totalExpenses,
    expenseCount: expenses.length,
    net: normalizeAmount(collected - totalExpenses),
    byMethod,
    salesCount: salesInRange.length,
  };
}

export function summarizeDay(
  movements: Movement[],
  payments: Payment[],
  date: DateKey,
): RangeSummary {
  return summarizeRange(movements, payments, { start: date, end: date });
}

/** Ventas con saldo por cobrar, de la más antigua a la más reciente. */
export function getOutstandingSales(
  movements: Movement[],
  payments: Payment[],
  query = '',
): OutstandingSummary {
  const normalizedQuery = query.trim().toLowerCase();

  const sales = getSaleBalances(movements, payments)
    .filter((balance) => balance.remaining > 0)
    .filter((balance) => {
      if (!normalizedQuery) {
        return true;
      }

      const customer = (balance.movement.customerName ?? '').toLowerCase();
      const concept = balance.movement.concept.toLowerCase();

      return customer.includes(normalizedQuery) || concept.includes(normalizedQuery);
    })
    .sort(
      (a, b) =>
        a.movement.occurredOn.localeCompare(b.movement.occurredOn) ||
        a.movement.createdAt.localeCompare(b.movement.createdAt),
    );

  return {
    sales,
    total: sumAmounts(sales.map((balance) => balance.remaining)),
    count: sales.length,
  };
}

/** Movimientos de un día, más recientes primero. */
export function movementsForDay(movements: Movement[], date: DateKey): Movement[] {
  return movements
    .filter((movement) => movement.occurredOn === date)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
