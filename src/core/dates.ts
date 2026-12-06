import type { DateKey, DateRange } from './types';

const DAY_LABELS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DAY_LABELS_LONG = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];
const MONTH_LABELS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
const MONTH_LABELS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Convierte un Date local a clave YYYY-MM-DD (sin desfase UTC). */
export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(now: Date = new Date()): DateKey {
  return toDateKey(now);
}

export function isDateKey(value: unknown): value is DateKey {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

/** Convierte YYYY-MM-DD a Date local a medianoche. Lanza si es inválida. */
export function fromDateKey(key: DateKey): Date {
  if (!isDateKey(key)) {
    throw new Error(`Fecha inválida: ${key}`);
  }

  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function compareDateKeys(a: DateKey, b: DateKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isWithinRange(key: DateKey, range: DateRange): boolean {
  return key >= range.start && key <= range.end;
}

/**
 * Inicio de semana. Por defecto lunes (semana laboral de tienda).
 */
export function startOfWeek(key: DateKey, weekStartsOn = 1): DateKey {
  const date = fromDateKey(key);
  const diff = (date.getDay() - weekStartsOn + 7) % 7;
  date.setDate(date.getDate() - diff);
  return toDateKey(date);
}

export function endOfWeek(key: DateKey, weekStartsOn = 1): DateKey {
  return addDays(startOfWeek(key, weekStartsOn), 6);
}

/** Rango lunes→domingo que contiene la fecha dada. */
export function weekRange(key: DateKey, weekStartsOn = 1): DateRange {
  return {
    start: startOfWeek(key, weekStartsOn),
    end: endOfWeek(key, weekStartsOn),
  };
}

/** "sáb 5 dic" */
export function formatDateLabel(key: DateKey): string {
  const date = fromDateKey(key);
  return `${DAY_LABELS[date.getDay()]} ${date.getDate()} ${MONTH_LABELS[date.getMonth()]}`;
}

/** "sábado 5 de diciembre" */
export function formatLongDate(key: DateKey): string {
  const date = fromDateKey(key);
  return `${DAY_LABELS_LONG[date.getDay()]} ${date.getDate()} de ${
    MONTH_LABELS_LONG[date.getMonth()]
  }`;
}

/** "30 nov – 6 dic 2026" (incluye año si cambia de año). */
export function formatRangeLabel(start: DateKey, end: DateKey): string {
  const startDate = fromDateKey(start);
  const endDate = fromDateKey(end);
  const sameYear = startDate.getFullYear() === endDate.getFullYear();

  const startLabel = `${startDate.getDate()} ${MONTH_LABELS[startDate.getMonth()]}${
    sameYear ? '' : ` ${startDate.getFullYear()}`
  }`;
  const endLabel = `${endDate.getDate()} ${MONTH_LABELS[endDate.getMonth()]} ${endDate.getFullYear()}`;

  return `${startLabel} – ${endLabel}`;
}

export function daysBetween(start: DateKey, end: DateKey): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((fromDateKey(end).getTime() - fromDateKey(start).getTime()) / MS_PER_DAY);
}
