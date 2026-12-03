import type { AttendanceRecord, DayKey, LessonEvent, SchoolType, Student, WeeklyLessons, WeeklySchedule } from '../types';
import { DAY_KEYS, dayKeyOf } from './dates';
import { inferFromClassName } from './school';

// ============================================================
// 이전 버전(회당 금액, 천원 단위) → 시간제 전환 제안
//   예) 회당 150 (=150,000원) · 시간당 100,000원  →  1시간 30분
// 확실하지 않은 값은 "확인 필요"로 표시해 사용자가 직접 확인하도록 합니다.
// ============================================================

export interface MigrationDraft {
  studentId: string;
  schoolType?: SchoolType;
  schoolName?: string;
  grade?: string;
  lessons: WeeklyLessons;
  hourlyRate: number;
  customRate: boolean;
  /** 이전 회당 금액 (원) */
  legacyPerSession: Partial<Record<DayKey, number>>;
  needsCheck: string[];
  legacyAbsences: number;
}

function cleanMinutes(m: number): number | null {
  const r5 = Math.round(m / 5) * 5;
  return r5 > 0 && Math.abs(m - r5) <= 1 ? r5 : null;
}

export function suggestMigration(
  student: Student,
  legacySchedule: Record<DayKey, boolean> | undefined,
  defaultRates: Record<SchoolType, number>,
): MigrationDraft {
  const inferred = inferFromClassName(student.className);
  const schoolType = student.schoolType || inferred.schoolType;
  const needsCheck: string[] = [];
  if (!schoolType) needsCheck.push('학교 구분');
  const grade = student.grade || inferred.grade;
  if (!grade) needsCheck.push('학년');

  const days = DAY_KEYS.filter((d) => legacySchedule?.[d] || student.dayRates?.[d]);
  const thousand = (d: DayKey) => student.dayRates?.[d] ?? student.pricePerClass ?? 0;

  // 이전 금액은 대부분 "시간당 100(천원)" 기준이라 먼저 시도, 안 맞으면 학교 기본 단가로 시도
  const schoolRateK = schoolType ? defaultRates[schoolType] / 1000 : 100;
  const candidates = Array.from(new Set([100, schoolRateK]));

  const lessons: WeeklyLessons = {};
  const legacyPerSession: Partial<Record<DayKey, number>> = {};
  let unclear = false;
  for (const d of days) {
    const price = thousand(d);
    legacyPerSession[d] = price * 1000;
    let minutes: number | null = null;
    for (const r of candidates) {
      minutes = cleanMinutes((price / r) * 60);
      if (minutes) break;
    }
    if (!minutes) {
      minutes = Math.max(10, Math.round(((price / 100) * 60) / 5) * 5);
      unclear = true;
    } else if (minutes % 10 !== 0) {
      unclear = true;
    }
    lessons[d] = { minutes };
  }
  if (days.length === 0) needsCheck.push('요일');
  if (unclear) needsCheck.push('수업 시간');

  return {
    studentId: student.id,
    schoolType,
    schoolName: student.schoolName || inferred.schoolName,
    grade,
    lessons,
    hourlyRate: schoolType ? defaultRates[schoolType] : defaultRates.korean,
    customRate: false,
    legacyPerSession,
    needsCheck,
    legacyAbsences: 0,
  };
}

/** 이전 출결의 결석 기록을 새 결석 기록으로 옮김 (그날 수업 전체 차감) */
export function legacyAbsenceEvents(
  studentId: string,
  attendance: AttendanceRecord[],
  lessons: WeeklyLessons,
): LessonEvent[] {
  return attendance
    .filter((a) => a.studentId === studentId && a.status === 'absent' && /^\d{4}-\d{2}-\d{2}$/.test(a.date))
    .map((a) => ({
      id: `legacy-${a.id}`,
      date: a.date,
      type: 'absent' as const,
      full: true,
      minutes: lessons[dayKeyOf(a.date)]?.minutes || 0,
      memo: undefined,
      createdAt: '2000-01-01T00:00:00.000Z',
    }));
}

export function needsMigration(s: Student): boolean {
  return !s.lessons && !(s.schedules && s.schedules.length > 0);
}

export type { WeeklySchedule };
