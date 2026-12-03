import type { DayKey } from '../types';

// 모든 날짜는 "현지 날짜 문자열"(yyyy-MM-dd)로 다룹니다.
// new Date('2026-12-03')처럼 UTC로 해석되는 실수를 막기 위해
// Date <-> 문자열 변환은 반드시 여기 함수만 사용합니다.

export const DAY_KEYS: DayKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export const DAY_LABEL: Record<DayKey, string> = {
  monday: '월',
  tuesday: '화',
  wednesday: '수',
  thursday: '목',
  friday: '금',
  saturday: '토',
  sunday: '일',
};

const JS_DAY_TO_KEY: DayKey[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toMonthKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function parseMonthKey(key: string): { year: number; month: number } {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m }; // month: 1~12
}

export function monthKeyOf(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function shiftMonth(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const d = new Date(year, month - 1 + delta, 1);
  return toMonthKey(d);
}

export function shiftDate(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function daysInMonth(monthKey: string): number {
  const { year, month } = parseMonthKey(monthKey);
  return new Date(year, month, 0).getDate();
}

export function datesOfMonth(monthKey: string): string[] {
  const n = daysInMonth(monthKey);
  const out: string[] = [];
  for (let i = 1; i <= n; i++) out.push(`${monthKey}-${pad(i)}`);
  return out;
}

export function firstDateOfMonth(monthKey: string): string {
  return `${monthKey}-01`;
}

export function lastDateOfMonth(monthKey: string): string {
  return `${monthKey}-${pad(daysInMonth(monthKey))}`;
}

export function dayKeyOf(dateKey: string): DayKey {
  return JS_DAY_TO_KEY[parseDateKey(dateKey).getDay()];
}

export function todayKey(): string {
  return toDateKey(new Date());
}

/** 수업료 발송일: 말일에서 offset일 전 (기본 2일 전) */
export function sendDateOf(monthKey: string, offsetDays: number): string {
  const n = daysInMonth(monthKey);
  const day = Math.max(1, n - offsetDays);
  return `${monthKey}-${pad(day)}`;
}

export function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateKey(fromKey).getTime();
  const b = parseDateKey(toKey).getTime();
  return Math.round((b - a) / 86400000);
}

/** '12/3(목)' */
export function shortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${d.getMonth() + 1}/${d.getDate()}(${DAY_LABEL[dayKeyOf(dateKey)]})`;
}

/** '12월 3일 (목)' */
export function longDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAY_LABEL[dayKeyOf(dateKey)]})`;
}

/** '2026년 12월' */
export function monthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${year}년 ${month}월`;
}

/** '2026.12.03' */
export function dotDate(dateKey: string): string {
  return dateKey.replace(/-/g, '.');
}

/**
 * '12/3', '12-3', '2026-12-03', '3' (이번 달 3일), '오늘', '어제', '내일'을
 * 기준 날짜(base)에 맞춰 yyyy-MM-dd로 바꿉니다. 실패하면 null.
 */
export function parseLooseDate(text: string, base: string): string | null {
  const t = text.trim();
  if (t === '오늘') return base;
  if (t === '어제') return shiftDate(base, -1);
  if (t === '내일') return shiftDate(base, 1);
  const { year: baseYear, month: baseMonth } = parseMonthKey(monthKeyOf(base));
  let y = baseYear;
  let m: number;
  let d: number;
  let match = t.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (match) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else if ((match = t.match(/^(\d{1,2})[-./](\d{1,2})$/))) {
    m = Number(match[1]);
    d = Number(match[2]);
  } else if ((match = t.match(/^(\d{1,2})일?$/))) {
    m = baseMonth;
    d = Number(match[1]);
  } else {
    return null;
  }
  const date = new Date(y, m - 1, d);
  if (date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toDateKey(date);
}
