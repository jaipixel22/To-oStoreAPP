import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addDays,
  formatRangeLabel,
  isDateKey,
  toDateKey,
  weekRange,
} from '../src/core/dates.ts';
import {
  ALL_PAYMENT_METHODS,
  normalizePaymentMethod,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
} from '../src/core/constants.ts';
import { formatMoney, normalizeAmount, parseAmount } from '../src/core/money.ts';
import {
  getInventoryStats,
  getSoldQuantities,
  itemStockLevel,
  saleItemsConcept,
  saleItemsLabel,
  saleLineTotal,
  saleLinesTotal,
} from '../src/core/inventory.ts';
import { buildSummaryText } from '../src/core/summaryText.ts';
import {
  getIncomeEvents,
  getOutstandingSales,
  getSaleBalance,
  movementsForDay,
  summarizeDay,
  summarizeRange,
} from '../src/core/summaries.ts';

const CREATED_AT = '2026-12-05T12:00:00.000Z';

function sale(overrides = {}) {
  return {
    id: 'sale-1',
    type: 'sale',
    amount: 100,
    concept: 'Calzado',
    paymentMethod: 'cash',
    status: 'paid',
    customerName: null,
    occurredOn: '2026-12-05',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function expense(overrides = {}) {
  return {
    ...sale(overrides),
    id: 'expense-1',
    type: 'expense',
    amount: 20,
    concept: 'Transporte',
  };
}

function payment(overrides = {}) {
  return {
    id: 'payment-1',
    movementId: 'sale-1',
    amount: 30,
    paymentMethod: 'cash',
    paidOn: '2026-12-05',
    createdAt: CREATED_AT,
    ...overrides,
  };
}

test('formatMoney formatea pesos colombianos sin centavos', () => {
  assert.equal(formatMoney(45000), '$ 45.000');
  assert.equal(formatMoney(1250000), '$ 1.250.000');
  assert.equal(formatMoney(0), '$ 0');
  assert.equal(formatMoney(-12500), '-$ 12.500');
  assert.equal(formatMoney(99999.6), '$ 100.000');
});

test('parseAmount interpreta montos COP como pesos enteros', () => {
  assert.equal(parseAmount('50000'), 50000);
  assert.equal(parseAmount('50.000'), 50000);
  assert.equal(parseAmount('$ 1.250.000'), 1250000);
  assert.equal(parseAmount('45,000'), 45000);
  assert.equal(parseAmount('35000'), 35000);
  assert.equal(parseAmount('1.234,56'), 1235); // se redondea al peso
  assert.equal(parseAmount('  '), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('0'), null);
});

test('métodos de pago de Colombia y compatibilidad con legado', () => {
  assert.deepEqual(PAYMENT_METHODS, ['cash', 'nequi', 'daviplata', 'transfer', 'card']);
  assert.equal(PAYMENT_METHOD_LABELS.cash, 'Efectivo');
  assert.equal(PAYMENT_METHOD_LABELS.nequi, 'Nequi');
  assert.equal(PAYMENT_METHOD_LABELS.daviplata, 'Daviplata');
  assert.equal(PAYMENT_METHOD_LABELS.transfer, 'Transferencia');
  assert.equal(PAYMENT_METHOD_LABELS.card, 'Datáfono');
  assert.equal(PAYMENT_METHOD_LABELS.mobile, 'Pago Móvil (antiguo)');
  assert.deepEqual(ALL_PAYMENT_METHODS, [...PAYMENT_METHODS, 'mobile']);

  assert.equal(normalizePaymentMethod('efectivo'), 'cash');
  assert.equal(normalizePaymentMethod('Nequi'), 'nequi');
  assert.equal(normalizePaymentMethod('Daviplata'), 'daviplata');
  assert.equal(normalizePaymentMethod('tarjeta'), 'card');
  assert.equal(normalizePaymentMethod('Pago Móvil'), 'mobile');
  assert.equal(normalizePaymentMethod('otro'), null);
});

test('normalizeAmount redondea a pesos enteros', () => {
  assert.equal(normalizeAmount(50000.4), 50000);
  assert.equal(normalizeAmount(50000.5), 50001);
  assert.equal(normalizeAmount(Number.NaN), 0);
});

test('date helpers trabajan en fecha local sin desfase UTC', () => {
  assert.equal(toDateKey(new Date(2026, 11, 5)), '2026-12-05');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(isDateKey('2026-12-05'), true);
  assert.equal(isDateKey('2026-02-30'), false);
  assert.equal(isDateKey('05-12-2026'), false);
});

test('weekRange usa lunes como inicio de semana', () => {
  assert.deepEqual(weekRange('2026-12-05'), {
    start: '2026-11-30',
    end: '2026-12-06',
  });
  assert.deepEqual(weekRange('2026-11-30'), {
    start: '2026-11-30',
    end: '2026-12-06',
  });
  assert.deepEqual(weekRange('2026-12-06'), {
    start: '2026-11-30',
    end: '2026-12-06',
  });
  assert.equal(formatRangeLabel('2026-11-30', '2026-12-06'), '30 nov – 6 dic 2026');
});

test('resumen diario suma cobros, abonos y gastos; excluye pendientes', () => {
  const movements = [
    sale({ id: 'paid-today', amount: 100, status: 'paid', occurredOn: '2026-12-05' }),
    sale({
      id: 'pending-today',
      amount: 50,
      status: 'pending',
      paymentMethod: 'mobile',
      customerName: 'Ana',
      occurredOn: '2026-12-05',
    }),
    expense({ id: 'expense-today', amount: 20, occurredOn: '2026-12-05' }),
    sale({
      id: 'pending-old',
      amount: 80,
      status: 'pending',
      paymentMethod: 'mobile',
      occurredOn: '2026-11-20',
    }),
    expense({ id: 'pending-expense', amount: 15, status: 'pending', occurredOn: '2026-12-05' }),
  ];
  const payments = [payment({ id: 'abono-old', movementId: 'pending-old', amount: 30 })];

  const day = summarizeDay(movements, payments, '2026-12-05');

  assert.equal(day.collected, 130);
  assert.equal(day.fromSales, 100);
  assert.equal(day.fromPayments, 30);
  assert.equal(day.expenses, 20);
  assert.equal(day.net, 110);
  assert.equal(day.pending, 50);
  assert.equal(day.pendingCount, 1);
  assert.equal(day.salesCount, 2);
  assert.equal(day.byMethod.find((item) => item.method === 'cash').amount, 130);
  assert.equal(day.byMethod.find((item) => item.method === 'mobile').amount, 0);
});

test('un abono posterior se refleja en el día en que se cobra', () => {
  const movements = [
    sale({
      id: 'pending',
      amount: 100,
      status: 'pending',
      occurredOn: '2026-12-05',
      customerName: 'Luis',
    }),
  ];
  const payments = [
    payment({ id: 'abono-1', movementId: 'pending', amount: 40, paidOn: '2026-12-06' }),
    payment({
      id: 'abono-2',
      movementId: 'pending',
      amount: 60,
      paidOn: '2026-12-07',
      paymentMethod: 'transfer',
    }),
  ];

  const balance = getSaleBalance(movements[0], payments);
  assert.equal(balance.paid, 100);
  assert.equal(balance.remaining, 0);

  const day6 = summarizeDay(movements, payments, '2026-12-06');
  assert.equal(day6.collected, 40);
  assert.equal(day6.fromPayments, 40);

  const day7 = summarizeDay(movements, payments, '2026-12-07');
  assert.equal(day7.collected, 60);
  assert.equal(day7.byMethod.find((item) => item.method === 'transfer').amount, 60);

  assert.equal(summarizeDay(movements, payments, '2026-12-05').collected, 0);
  assert.deepEqual(getOutstandingSales(movements, payments).sales, []);
});

test('pendientes ordena por fecha y calcula saldo restante', () => {
  const movements = [
    sale({
      id: 'pending-old',
      amount: 80,
      status: 'pending',
      occurredOn: '2026-11-20',
      customerName: 'Ana',
      concept: 'Balón',
    }),
    sale({
      id: 'pending-new',
      amount: 50,
      status: 'pending',
      occurredOn: '2026-12-05',
      customerName: 'Luis',
      concept: 'Ropa',
    }),
    sale({ id: 'paid', amount: 30, status: 'paid', occurredOn: '2026-12-04' }),
  ];
  const payments = [payment({ id: 'p1', movementId: 'pending-old', amount: 30 })];

  const outstanding = getOutstandingSales(movements, payments);
  assert.equal(outstanding.count, 2);
  assert.equal(outstanding.total, 100);
  assert.equal(outstanding.sales[0].movement.id, 'pending-old');
  assert.equal(outstanding.sales[0].remaining, 50);

  const filtered = getOutstandingSales(movements, payments, 'ana');
  assert.equal(filtered.count, 1);
  assert.equal(filtered.total, 50);
});

test('cuadre semanal desglosa por método y excluye pendientes no cobrados', () => {
  const movements = [
    sale({ id: 'paid', amount: 100, status: 'paid', occurredOn: '2026-12-01' }),
    sale({
      id: 'pending-new',
      amount: 50,
      status: 'pending',
      paymentMethod: 'mobile',
      occurredOn: '2026-12-05',
      customerName: 'Ana',
    }),
    sale({
      id: 'pending-old',
      amount: 80,
      status: 'pending',
      paymentMethod: 'mobile',
      occurredOn: '2026-11-20',
    }),
    expense({ id: 'expense', amount: 20, occurredOn: '2026-12-03' }),
  ];
  const payments = [
    payment({ id: 'abono-old-1', movementId: 'pending-old', amount: 30, paidOn: '2026-12-02' }),
    payment({
      id: 'abono-old-2',
      movementId: 'pending-old',
      amount: 50,
      paidOn: '2026-12-06',
      paymentMethod: 'card',
    }),
  ];

  const week = summarizeRange(movements, payments, weekRange('2026-12-05'));

  assert.equal(week.collected, 180); // 100 venta + 30 + 50 abonos
  assert.equal(week.fromSales, 100);
  assert.equal(week.fromPayments, 80);
  assert.equal(week.expenses, 20);
  assert.equal(week.net, 160);
  assert.equal(week.pending, 50); // solo la venta pendiente creada en la semana
  assert.equal(week.pendingCount, 1);
  assert.equal(week.byMethod.find((item) => item.method === 'cash').amount, 130);
  assert.equal(week.byMethod.find((item) => item.method === 'card').amount, 50);
  assert.equal(week.byMethod.find((item) => item.method === 'mobile').amount, 0);
  assert.equal(week.byMethod.find((item) => item.method === 'nequi').amount, 0);
  assert.equal(week.byMethod.find((item) => item.method === 'daviplata').amount, 0);
});

test('getIncomeEvents no cuenta dos veces una venta pendiente', () => {
  const movements = [
    sale({ id: 'pending', amount: 100, status: 'pending', occurredOn: '2026-12-05' }),
  ];
  const payments = [
    payment({ id: 'abono', movementId: 'pending', amount: 40, paidOn: '2026-12-05' }),
  ];

  const events = getIncomeEvents(movements, payments);
  assert.equal(events.length, 1);
  assert.equal(events[0].amount, 40);
  assert.equal(events[0].source, 'payment');
  assert.equal(summarizeDay(movements, payments, '2026-12-05').collected, 40);
});

test('texto del cuadre para WhatsApp resume los totales', () => {
  const movements = [
    sale({ id: 'paid', amount: 100, status: 'paid', occurredOn: '2026-12-01' }),
    sale({
      id: 'pending',
      amount: 50,
      status: 'pending',
      paymentMethod: 'mobile',
      occurredOn: '2026-12-05',
      customerName: 'Ana',
    }),
    expense({ id: 'expense', amount: 20, occurredOn: '2026-12-03' }),
  ];

  const text = buildSummaryText(
    summarizeRange(movements, [], { start: '2026-11-30', end: '2026-12-06' }),
  );

  assert.match(text, /Cuadre ToñoStore \(COP\)/);
  assert.match(text, /Moneda: COP \(pesos colombianos\)/);
  assert.match(text, /30 nov – 6 dic 2026/);
  assert.match(text, /Ventas cobradas: \$ 100/);
  assert.match(text, /• Efectivo: \$ 100/);
  assert.match(text, /Ventas pendientes: \$ 50 \(1\)/);
  assert.match(text, /Gastos: \$ 20/);
  assert.match(text, /Resultado neto: \$ 80/);
});

test('el resumen conserva métodos de pago antiguos', () => {
  const movements = [
    sale({
      id: 'legacy',
      amount: 70000,
      paymentMethod: 'mobile',
      occurredOn: '2026-12-02',
    }),
  ];

  const text = buildSummaryText(
    summarizeRange(movements, [], { start: '2026-11-30', end: '2026-12-06' }),
  );

  assert.match(text, /• Pago Móvil \(antiguo\): \$ 70\.000/);
});

test('movementsForDay devuelve solo el día, más reciente primero', () => {
  const movements = [
    sale({ id: 'a', occurredOn: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z' }),
    sale({ id: 'b', occurredOn: '2026-12-06' }),
    sale({ id: 'c', occurredOn: '2026-12-05', createdAt: '2026-12-05T18:00:00.000Z' }),
  ];

  assert.deepEqual(
    movementsForDay(movements, '2026-12-05').map((movement) => movement.id),
    ['c', 'a'],
  );
});

test('totales, etiqueta y concepto de las líneas de inventario', () => {
  const lines = [
    { itemId: 'camisa', name: 'Camisa', quantity: 2, unitPrice: 45000 },
    { itemId: 'gorra', name: 'Gorra', quantity: 1, unitPrice: 25000 },
  ];

  assert.equal(saleLineTotal(lines[0]), 90000);
  assert.equal(saleLinesTotal(lines), 115000);
  assert.equal(saleLinesTotal([]), 0);
  assert.equal(saleLinesTotal(null), 0);
  assert.equal(saleItemsLabel(lines), '2 × Camisa · 1 × Gorra');
  assert.equal(saleItemsConcept(lines), 'Camisa, Gorra');
});

test('getSoldQuantities suma las unidades vendidas por producto', () => {
  const movements = [
    sale({
      id: 'venta-1',
      items: [{ itemId: 'camisa', name: 'Camisa', quantity: 2, unitPrice: 45000 }],
    }),
    sale({
      id: 'venta-2',
      items: [
        { itemId: 'camisa', name: 'Camisa', quantity: 1, unitPrice: 45000 },
        { itemId: 'gorra', name: 'Gorra', quantity: 3, unitPrice: 25000 },
      ],
    }),
    expense({
      id: 'gasto',
      items: [{ itemId: 'camisa', name: 'Camisa', quantity: 9, unitPrice: 45000 }],
    }),
    sale({ id: 'venta-vieja' }),
  ];

  assert.deepEqual(getSoldQuantities(movements), { camisa: 3, gorra: 3 });
});

test('nivel de stock y estadísticas del inventario', () => {
  const base = {
    name: 'Producto',
    category: 'Ropa',
    variant: null,
    cost: 1000,
    price: 2000,
    stock: 5,
    minStock: 2,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  };

  const items = [
    { ...base, id: 'ok', stock: 5, cost: 1000, price: 2000, minStock: 2 },
    { ...base, id: 'bajo', stock: 2, cost: 500, price: 1000, minStock: 2 },
    { ...base, id: 'agotado', stock: 0, cost: 800, price: 1500, minStock: 1 },
  ];

  assert.equal(itemStockLevel(items[0]), 'ok');
  assert.equal(itemStockLevel(items[1]), 'low');
  assert.equal(itemStockLevel(items[2]), 'out');

  assert.deepEqual(getInventoryStats(items), {
    itemCount: 3,
    unitCount: 7,
    costValue: 6000,
    saleValue: 12000,
    lowStockCount: 2,
    outOfStockCount: 1,
  });
});
