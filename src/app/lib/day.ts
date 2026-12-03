import type { LessonEvent, Student } from '../types';
import { dayKeyOf, datesOfMonth } from './dates';
import { gradeOrder, schoolOrder } from './school';
import { lessonsOn, scheduledMinutesOn, weeklyMinutes } from './tuition';
import { needsMigration } from './migration';

export interface DayLesson {
  student: Student;
  minutes: number;
  start?: string;
  deductions: LessonEvent[]; // 결석·휴강
  deducted: number;
  status: 'held' | 'absent' | 'cancel' | 'partial';
}

export function compareStudents(a: Student, b: Student): number {
  const st = schoolOrder(a.schoolType) - schoolOrder(b.schoolType);
  if (st !== 0) return st;
  const g = gradeOrder(a.grade) - gradeOrder(b.grade);
  if (g !== 0) return g;
  return a.displayName.localeCompare(b.displayName, 'ko') || a.subject.localeCompare(b.subject, 'ko');
}

export function deductionOn(student: Student, date: string, scheduled: number) {
  const deductions = (student.events || []).filter((e) => e.date === date && e.type !== 'makeup');
  let remaining = scheduled;
  let absent = 0;
  let cancel = 0;
  for (const e of deductions) {
    const want = e.full ? remaining : Math.min(e.minutes, remaining);
    if (want <= 0) continue;
    if (e.type === 'cancel') cancel += want;
    else absent += want;
    remaining -= want;
  }
  const deducted = absent + cancel;
  const status: DayLesson['status'] =
    deducted === 0 ? 'held' : deducted < scheduled ? 'partial' : cancel >= absent ? 'cancel' : 'absent';
  return { deductions, deducted, status };
}

/** 그날 수업이 있는 학생들 (시작 시각 → 학교 → 학년 → 이름 순) */
export function lessonsOnDate(students: Student[], date: string): DayLesson[] {
  const out: DayLesson[] = [];
  for (const s of students) {
    if (needsMigration(s)) continue;
    const minutes = scheduledMinutesOn(s, date);
    if (minutes <= 0) continue;
    const lesson = lessonsOn(s, date)[dayKeyOf(date)];
    out.push({ student: s, minutes, start: lesson?.start, ...deductionOn(s, date, minutes) });
  }
  return out.sort((a, b) => {
    if (a.start && b.start && a.start !== b.start) return a.start.localeCompare(b.start);
    if (a.start && !b.start) return -1;
    if (!a.start && b.start) return 1;
    return compareStudents(a.student, b.student);
  });
}

export function makeupsOnDate(students: Student[], date: string): { student: Student; event: LessonEvent }[] {
  const out: { student: Student; event: LessonEvent }[] = [];
  for (const s of students) {
    for (const e of s.events || []) {
      if (e.date === date && e.type === 'makeup') out.push({ student: s, event: e });
    }
  }
  return out.sort((a, b) => compareStudents(a.student, b.student));
}

/** 이 학생의 해당 월 정규 수업 날짜 */
export function scheduledDatesInMonth(s: Student, monthKey: string): { date: string; minutes: number }[] {
  return datesOfMonth(monthKey)
    .map((date) => ({ date, minutes: scheduledMinutesOn(s, date) }))
    .filter((x) => x.minutes > 0);
}

/** 보충 기본 시간: 가장 흔한 정규 수업 시간 */
export function typicalMinutes(s: Student | undefined): number {
  if (!s?.lessons) return 60;
  const counts = new Map<number, number>();
  Object.values(s.lessons).forEach((l) => {
    if (l && l.minutes > 0) counts.set(l.minutes, (counts.get(l.minutes) || 0) + 1);
  });
  let best = 60;
  let bestCount = 0;
  counts.forEach((c, m) => {
    if (c > bestCount) {
      best = m;
      bestCount = c;
    }
  });
  return weeklyMinutes(s.lessons) > 0 ? best : 60;
}
