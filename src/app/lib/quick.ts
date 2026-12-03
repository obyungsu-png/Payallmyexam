import type { LessonEventType, Student } from '../types';
import { parseLooseDate } from './dates';
import { parseDuration } from './format';
import { needsMigration } from './migration';
import { scheduledMinutesOn } from './tuition';

// 빠른 입력 문장 해석
//   "김민준 결석"            → 선택한 날짜, 그날 수업 전체 결석
//   "김민준 지각 30분"       → 부분 결석 30분
//   "김민준 12/5 보충 1.5"   → 12/5 보충 1시간 30분
//   "김민준 수학 보충 2시간 시험대비" → 과목 지정 + 메모

export type QuickResult =
  | {
      ok: true;
      student: Student;
      date: string;
      type: LessonEventType;
      full: boolean;
      minutes: number;
      memo?: string;
    }
  | { ok: false; error: string };

const TYPE_WORDS: { re: RegExp; type: LessonEventType; memo?: string; partial?: boolean }[] = [
  { re: /^결석$/, type: 'absent' },
  { re: /^(지각|조퇴)$/, type: 'absent', partial: true },
  { re: /^휴강$/, type: 'cancel' },
  { re: /^(보충|보강|추가|추가수업)$/, type: 'makeup' },
];

export function parseQuick(text: string, students: Student[], baseDate: string): QuickResult {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { ok: false, error: '내용을 입력해주세요' };

  let type: LessonEventType | undefined;
  let partialWord: string | undefined;
  let date = baseDate;
  let minutes = 0;
  const rest: string[] = [];
  const pool = students.filter((s) => !needsMigration(s));
  const names = new Set(pool.map((s) => s.displayName));
  let name: string | undefined;
  let subject: string | undefined;

  for (const t of tokens) {
    const tw = TYPE_WORDS.find((w) => w.re.test(t));
    if (tw && !type) {
      type = tw.type;
      if (tw.partial) partialWord = t;
      continue;
    }
    if (!name && names.has(t)) {
      name = t;
      continue;
    }
    if (/[/\-]|^\d{1,2}일$|^(오늘|어제|내일)$/.test(t)) {
      const d = parseLooseDate(t, baseDate);
      if (d) {
        date = d;
        continue;
      }
    }
    const dur = parseDuration(t);
    if (dur !== null && /^[\d.:]+(h|시간|분|m|min)?(\d+분|반)?$/i.test(t)) {
      minutes += dur;
      continue;
    }
    if (name && !subject && pool.some((s) => s.displayName === name && s.subject === t)) {
      subject = t;
      continue;
    }
    rest.push(t);
  }

  // 이름을 정확히 못 찾았으면 앞글자로 찾기
  if (!name) {
    for (let i = 0; i < rest.length; i++) {
      const matches = Array.from(names).filter((n) => n.startsWith(rest[i]));
      if (matches.length === 1) {
        name = matches[0];
        rest.splice(i, 1);
        break;
      }
    }
  }
  if (!name) return { ok: false, error: '학생 이름을 찾지 못했습니다' };
  if (!type) return { ok: false, error: '결석 / 보충 / 휴강 중 하나를 적어주세요' };

  if (!subject) {
    for (let i = 0; i < rest.length; i++) {
      if (pool.some((s) => s.displayName === name && s.subject === rest[i])) {
        subject = rest[i];
        rest.splice(i, 1);
        break;
      }
    }
  }

  let matches = pool.filter((s) => s.displayName === name && (!subject || s.subject === subject));
  if (matches.length > 1 && type !== 'makeup') {
    const onDay = matches.filter((s) => scheduledMinutesOn(s, date) > 0);
    if (onDay.length >= 1) matches = onDay;
  }
  if (matches.length > 1) {
    const subjects = matches.map((s) => s.subject).join(', ');
    return { ok: false, error: `${name} 학생이 여러 명(과목)입니다. 과목을 함께 적어주세요: ${subjects}` };
  }
  const student = matches[0];
  if (!student) return { ok: false, error: '학생을 찾지 못했습니다' };

  if (type === 'makeup') {
    return {
      ok: true,
      student,
      date,
      type,
      full: false,
      minutes: minutes || 0,
      memo: rest.join(' ') || undefined,
    };
  }

  const scheduled = scheduledMinutesOn(student, date);
  if (scheduled <= 0) return { ok: false, error: `${name} 학생은 이 날짜에 정규 수업이 없습니다` };
  const memoParts = [...(partialWord ? [partialWord] : []), ...rest];
  return {
    ok: true,
    student,
    date,
    type,
    full: minutes === 0,
    minutes: minutes === 0 ? scheduled : Math.min(minutes, scheduled),
    memo: memoParts.join(' ') || undefined,
  };
}
