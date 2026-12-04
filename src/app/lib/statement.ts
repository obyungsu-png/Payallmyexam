import type { LessonEvent, Student } from '../types';
import { footNoteLines, type AppSettings } from './settings';
import {
  displayPriceLines,
  familyKey,
  groupFamilies,
  hasOwnRate,
  issuedView,
  type CalcOptions,
  type FamilyMonth,
  type StudentMonth,
} from './tuition';
import { dayKeyOf, DAY_LABEL, lastDateOfMonth, monthKeyOf, parseMonthKey, sendDateOf, shiftMonth, shortDate, toDateKey, todayKey } from './dates';
import { duration, num, signedWon, won } from './format';
import { SCHOOL_LABEL } from './school';

// ============================================================
// 명세서(청구서/영수증) 내용 만들기 — 화면·인쇄·문자 복사가 같은 계산을 씀
// ============================================================

export interface TimelineRow {
  date: string;
  kind: 'lesson' | 'absent' | 'cancel' | 'partial' | 'makeup';
  minutes: number; // 실제 반영 시간 (수업은 +, 차감은 −)
  scheduled?: number;
  memo?: string;
  planned: boolean; // 기준일 이후 예정 수업
}

export interface LateChange {
  subject: string;
  event: LessonEvent;
}

export interface Statement {
  family: FamilyMonth;
  /** 발송 뒤 기록되어 다음 달에 정산될 변동 */
  late: LateChange[];
  lateAmount: number;
}

/** 명세서용 데이터 (같은 학생의 여러 과목을 한 장으로) */
export function buildStatement(students: Student[], primaryId: string, monthKey: string, opts: CalcOptions): Statement | null {
  const primary = students.find((s) => s.id === primaryId);
  if (!primary) return null;
  const key = familyKey(primary);
  const members = students.filter((s) => familyKey(s) === key);
  const views = members.map((s) => ({ s, v: issuedView(s, monthKey, opts) }));
  const family = groupFamilies(views.map((x) => x.v.m))[0];
  if (!family) return null;
  return {
    family,
    late: views.flatMap((x) => x.v.late.map((event) => ({ subject: x.s.subject, event }))).sort((a, b) => a.event.date.localeCompare(b.event.date)),
    lateAmount: views.reduce((s, x) => s + x.v.lateAmount, 0),
  };
}

/** 명세서 기준일: 발송했다면 발송일, 아니면 오늘 */
export function asOfDate(m: StudentMonth): string {
  return m.issued ? toDateKey(new Date(m.issued.issuedAt)) : todayKey();
}

export function timeline(m: StudentMonth): TimelineRow[] {
  const asOf = asOfDate(m);
  const rows: TimelineRow[] = [];
  for (const s of m.sessions) {
    const memo = s.events.map((e) => e.memo).filter(Boolean).join(', ') || undefined;
    if (s.status === 'held') {
      rows.push({ date: s.date, kind: 'lesson', minutes: s.scheduledMinutes, scheduled: s.scheduledMinutes, planned: s.date > asOf });
    } else {
      rows.push({
        date: s.date,
        kind: s.status,
        minutes: s.scheduledMinutes - s.deductedMinutes,
        scheduled: s.scheduledMinutes,
        memo,
        planned: false,
      });
    }
  }
  for (const e of m.makeups) {
    const own = hasOwnRate(e, m.rate) ? `시간당 ${num(e.rate!)}원` : '';
    const memo = [e.memo, own].filter(Boolean).join(' · ') || undefined;
    rows.push({ date: e.date, kind: 'makeup', minutes: e.minutes, memo, planned: e.date > asOf });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'makeup' ? 1 : -1));
}

export function periodLabel(monthKey: string): string {
  return `${monthKey.replace('-', '.')}.01 ~ ${lastDateOfMonth(monthKey).slice(5).replace('-', '.')}`;
}

export function monthName(monthKey: string): string {
  return `${parseMonthKey(monthKey).month}월`;
}

export function familyTagline(f: FamilyMonth): string {
  const s = f.primary;
  return [s.grade, s.schoolName || (s.schoolType ? SCHOOL_LABEL[s.schoolType] : '')].filter(Boolean).join(' · ');
}

function eventLine(e: LessonEvent): string {
  return `${shortDate(e.date)} ${e.type === 'makeup' ? '보충' : e.type === 'cancel' ? '휴강' : '결석'}${e.memo ? `(${e.memo})` : ''}`;
}

/** 카카오톡·문자로 보낼 안내문 */
export function statementText(st: Statement, monthKey: string, settings: AppSettings, link?: string): string {
  const f = st.family;
  const L: string[] = [];
  const title = settings.academyName ? `[${settings.academyName}] ` : '';
  L.push(`${title}${f.name} 학생 ${monthName(monthKey)} 수업료 안내`);
  const tag = familyTagline(f);
  if (tag) L.push(tag);
  L.push('');

  for (const m of f.members) {
    L.push(`■ ${m.student.subject} (시간당 ${num(m.rate)}원)`);
    const held = m.sessions.length;
    L.push(`· 정규 ${held}회 ${duration(m.scheduledMinutes)}`);
    for (const s of m.sessions.filter((x) => x.deductedMinutes > 0)) {
      const label = s.status === 'cancel' ? '휴강' : s.status === 'partial' ? '일부 결석' : '결석';
      const memo = s.events.map((e) => e.memo).filter(Boolean).join(', ');
      L.push(`· ${label} ${shortDate(s.date)} −${duration(s.deductedMinutes)}${memo ? ` (${memo})` : ''}`);
    }
    for (const e of m.makeups) {
      const own = hasOwnRate(e, m.rate) ? `, 시간당 ${num(e.rate!)}원` : '';
      const note = [e.memo, own.slice(2)].filter(Boolean).join(', ');
      L.push(`· 보충 ${shortDate(e.date)} +${duration(e.minutes)}${note ? ` (${note})` : ''}`);
    }
    for (const l of displayPriceLines(m)) {
      const head = l.makeup ? `보충 ${shortDate(l.makeup.date)} ` : '';
      L.push(`→ ${head}${duration(l.minutes)} × ${num(l.rate)}원 = ${num(l.shown)}원`);
    }
    if (m.roundingDiff !== 0) L.push(`· 단수 정리 ${signedWon(m.roundingDiff)}`);
    for (const a of m.adjustments) L.push(`· ${a.label} ${signedWon(a.amount)}`);
    if (m.carryIn !== 0 && m.carryFrom) {
      const detail = m.carryFrom.events.map(eventLine).join(', ');
      L.push(`· ${monthName(m.carryFrom.monthKey)} 정산 차액 ${signedWon(m.carryIn)}${detail ? ` (${detail})` : ''}`);
    }
    if (m.changedAfterIssue !== 0) {
      L.push(`· 발송 금액 유지 ${signedWon(-m.changedAfterIssue)} (차액 ${signedWon(m.changedAfterIssue)}은 ${monthName(shiftMonth(monthKey, 1))}에 정산)`);
    }
    if (f.members.length > 1) L.push(`= ${m.student.subject} 소계 ${won(m.due)}`);
    L.push('');
  }

  L.push(`청구 금액: ${won(f.due)}`);
  if (st.lateAmount !== 0) {
    const detail = st.late.map((x) => eventLine(x.event)).join(', ');
    L.push(`· 발송 후 변동 ${signedWon(st.lateAmount)}${detail ? ` (${detail})` : ''} → ${monthName(shiftMonth(monthKey, 1))} 수업료에서 정산`);
  }
  if (f.paid) {
    const paidAt = f.members.map((m) => m.record.paidAt).filter(Boolean).sort().pop();
    if (paidAt) L.push(`납부 완료: ${paidAt.replace(/-/g, '.')} (감사합니다)`);
  } else if (settings.bankAccount) {
    L.push(`입금 계좌: ${[settings.bankName, settings.bankAccount].filter(Boolean).join(' ')}${settings.bankHolder ? ` (${settings.bankHolder})` : ''}`);
  }

  const teacher = teacherNoteOf(f);
  if (teacher) {
    L.push('');
    L.push(`[선생님 한마디]`);
    L.push(teacher);
  }
  const planned = plannedNote(f, monthKey);
  const foot = footNoteLines(settings);
  if (planned || foot.length > 0) {
    L.push('');
    if (planned) L.push(`※ ${planned}`);
    for (const line of foot) L.push(`※ ${line}`);
  }
  if (link) {
    L.push('');
    L.push(`상세 명세서: ${link}`);
  }
  return L.join('\n');
}

// ============================================================
// 명세서 요약: 정규 수업은 요일별로 한 줄, 결석·휴강·보충만 따로 한 줄씩
// (날짜마다 한 줄씩 쓰면 인쇄가 2장이 넘어가서)
// ============================================================

export interface WeekdayDate {
  date: string;
  day: number; // 일(1~31)
  planned: boolean;
  status: TimelineRow['kind'];
}

export interface WeekdayGroup {
  key: string;
  weekday: string; // '화'
  perLesson: number; // 회당 수업 시간 (분)
  dates: WeekdayDate[];
  count: number; // 이 요일 정규 수업 횟수
  minutes: number; // 실제 반영 시간 (차감 후)
}

export function weekdayGroups(m: StudentMonth): WeekdayGroup[] {
  const order = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const map = new Map<string, WeekdayGroup & { order: number }>();
  for (const r of timeline(m)) {
    if (r.kind === 'makeup' || !r.scheduled) continue;
    const dk = dayKeyOf(r.date);
    const key = `${dk}-${r.scheduled}`;
    const g =
      map.get(key) ||
      { key, weekday: DAY_LABEL[dk], perLesson: r.scheduled, dates: [], count: 0, minutes: 0, order: order.indexOf(dk) * 10000 + r.scheduled };
    g.dates.push({ date: r.date, day: Number(r.date.slice(8, 10)), planned: r.planned, status: r.kind });
    g.count += 1;
    g.minutes += r.minutes;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.order - b.order);
}

/** 정규 수업과 다르게 처리된 날 (결석·휴강·일부 결석·보충) */
export function changeRows(m: StudentMonth): TimelineRow[] {
  return timeline(m).filter((r) => r.kind !== 'lesson');
}

/** 선생님 한마디 (여러 과목이면 겹치지 않게 이어 붙임) */
export function teacherNoteOf(f: FamilyMonth): string {
  const notes = f.members.map((m) => m.record.teacherNote?.trim()).filter((x): x is string => !!x);
  return [...new Set(notes)].join('\n');
}

/** 말일 전 발송: 기준일 이후 수업은 예정 기준이라는 안내 */
export function plannedNote(f: FamilyMonth, monthKey: string): string | null {
  const rows = f.members.flatMap((m) => timeline(m)).filter((r) => r.planned);
  if (rows.length === 0) return null;
  const first = rows.map((r) => r.date).sort()[0];
  return `${shortDate(first)} 이후 수업은 예정 기준으로 포함되었으며, 결석·보충 등 변동은 ${monthName(shiftMonth(monthKey, 1))} 수업료에서 정산됩니다.`;
}

export function sendDateLabel(monthKey: string, settings: AppSettings): string {
  const d = sendDateOf(monthKey, settings.sendOffsetDays);
  return `${shortDate(d)}`;
}

export function weekdayLabel(dateKey: string): string {
  return DAY_LABEL[dayKeyOf(dateKey)];
}

export { monthKeyOf };
