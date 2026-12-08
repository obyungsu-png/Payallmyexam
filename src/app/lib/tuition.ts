import type {
  Adjustment,
  IssuedSnapshot,
  LessonEvent,
  MonthRecord,
  RateVersion,
  ScheduleVersion,
  SchoolType,
  Student,
  WeeklyLessons,
} from '../types';
import { datesOfMonth, dayKeyOf, monthKeyOf, shiftMonth, DAY_KEYS } from './dates';

// ============================================================
// 시간제 수업료 계산 엔진 (순수 함수)
//
//   청구 시간 = 정규 수업 시간 − 결석·휴강 시간 + 보충 시간
//   수업료   = 청구 시간 × 시간당 단가        (분 단위로 계산 후 원 단위 반올림)
//   청구액   = 수업료 + 조정 항목 + 전월 차액
//
// 전월 차액: 수업료는 말일 2일 전에 발송되므로, 발송 이후에 생긴
// 결석·보충 등은 그 달 금액과 발송 금액의 차이로 계산해 다음 달에 반영합니다.
// ============================================================

export type Rounding = 1 | 10 | 100 | 1000;

export interface CalcOptions {
  rounding: Rounding; // 이 단위 미만 버림 (1 = 원 단위 반올림만)
}

export interface SessionLine {
  date: string;
  scheduledMinutes: number;
  deductedMinutes: number;
  status: 'held' | 'absent' | 'cancel' | 'partial';
  events: LessonEvent[]; // 그날의 결석·휴강 기록
}

export interface StudentMonth {
  student: Student;
  monthKey: string;
  ready: boolean; // 단가·시간표가 설정되어 계산 가능한지
  rate: number;
  sessions: SessionLine[];
  makeups: LessonEvent[];
  ignored: LessonEvent[]; // 수업이 없는 날의 결석 등 (계산에서 제외됨)
  scheduledMinutes: number;
  absentMinutes: number;
  cancelMinutes: number;
  makeupMinutes: number;
  billableMinutes: number;
  /** 수업료 계산 줄: 평소 단가 시간 1줄 + 다른 단가 보충마다 1줄 */
  priceLines: PriceLine[];
  exactTuition: number; // 원 단위 반올림 전
  tuition: number; // 반올림·절사 후 수업료
  roundingDiff: number; // 절사로 빠진 금액 (0 이하)
  adjustments: Adjustment[];
  adjustmentTotal: number;
  carryIn: number; // 전월 차액
  carryFrom?: { monthKey: string; events: LessonEvent[] };
  total: number; // 실시간 계산 청구액
  record: MonthRecord;
  issued?: IssuedSnapshot;
  /** 발송 후 금액이 바뀐 만큼 (다음 달로 넘어감) */
  changedAfterIssue: number;
  /** 학부모가 내야 할 금액 (발송했다면 발송 금액) */
  due: number;
  paid: boolean;
}

/** "1시간 30분 × 100 = 150" 한 줄 */
export interface PriceLine {
  minutes: number;
  rate: number;
  amount: number; // 반올림 전
  /** 다른 단가로 계산한 보충이면 그 기록 */
  makeup?: LessonEvent;
}

/**
 * 화면·명세서에 쓸 계산 줄 (원 단위로 반올림).
 * 줄마다 반올림한 합이 전체 반올림 금액과 1원이라도 어긋나지 않게 첫 줄에서 맞춥니다.
 * 평소 단가 시간이 0이고 다른 단가 보충만 있으면 첫 줄은 빼고 보여줍니다.
 */
export function displayPriceLines(m: StudentMonth): (PriceLine & { shown: number })[] {
  const lines = m.priceLines.map((l) => ({ ...l, shown: Math.round(l.amount) }));
  const target = Math.round(m.exactTuition);
  const diff = target - lines.reduce((s, l) => s + l.shown, 0);
  const visible = lines.filter((l, i) => i > 0 || l.minutes > 0 || lines.length === 1);
  if (visible.length > 0) visible[0].shown += diff;
  return visible;
}

/** 이 보충에 평소와 다른 단가가 정해져 있는지 */
export function hasOwnRate(e: LessonEvent, rate: number): boolean {
  return e.type === 'makeup' && typeof e.rate === 'number' && e.rate > 0 && e.rate !== rate;
}

const EMPTY_RECORD: MonthRecord = {};

export function lessonsOn(student: Student, dateKey: string): WeeklyLessons {
  const versions = student.schedules;
  if (versions && versions.length > 0) {
    const sorted = [...versions].sort((a, b) => a.from.localeCompare(b.from));
    let current = sorted[0].lessons;
    for (const v of sorted) {
      if (v.from <= dateKey) current = v.lessons;
      else break;
    }
    return current || {};
  }
  return student.lessons || {};
}

export function scheduledMinutesOn(student: Student, dateKey: string): number {
  if (student.startDate && dateKey < student.startDate) return 0;
  if (student.endDate && dateKey > student.endDate) return 0;
  const lesson = lessonsOn(student, dateKey)[dayKeyOf(dateKey)];
  return lesson && lesson.minutes > 0 ? lesson.minutes : 0;
}

export function scheduleOnlyMonth(student: Student, monthKey: string, lessons: WeeklyLessons): ScheduleVersion[] {
  const from = `${monthKey}-01`;
  const nextFrom = `${shiftMonth(monthKey, 1)}-01`;
  const versions = student.schedules?.length
    ? student.schedules
    : [{ from: '0000-01-01', lessons: student.lessons || {} }];
  const before = versions.filter((v) => v.from < from);
  const after = versions.filter((v) => v.from >= nextFrom);
  const previous = [...versions].sort((a, b) => a.from.localeCompare(b.from)).filter((v) => v.from < from).pop();
  const restore = after.some((v) => v.from === nextFrom)
    ? []
    : [{ from: nextFrom, lessons: previous?.lessons || student.lessons || {} }];
  return [...before, { from, lessons }, ...restore, ...after].sort((a, b) => a.from.localeCompare(b.from));
}

export function rateFor(student: Student, monthKey: string): number {
  const history = student.rateHistory;
  if (history && history.length > 0) {
    const sorted = [...history].sort((a, b) => a.from.localeCompare(b.from));
    let rate = sorted[0].rate;
    for (const v of sorted) {
      if (v.from <= monthKey) rate = v.rate;
      else break;
    }
    return rate;
  }
  return student.hourlyRate || 0;
}

// ============================================================
// 단가 변경 범위
// 단가를 바꾸면 "아직 발송·입금하지 않은 달" 전부에 적용합니다.
// 이미 발송하거나 입금받은 달은 그 금액을 그대로 둡니다.
// ============================================================

/** 맨 처음 달 (이력의 기준점) */
export const FIRST_MONTH = '0000-01';

/** 발송 또는 입금한 마지막 달의 다음 달. 그런 달이 없으면 FIRST_MONTH (모든 달) */
export function firstOpenMonth(student: Student): string {
  const locked = Object.entries(student.months || {})
    .filter(([, r]) => r.issued || r.paidAt)
    .map(([k]) => k)
    .sort();
  return locked.length ? shiftMonth(locked[locked.length - 1], 1) : FIRST_MONTH;
}

/**
 * from 달부터 rate를 적용한 새 단가 이력.
 * from 이전 달은 원래 단가 유지, from 이후에 잡혀 있던 단가 변경은 지웁니다.
 * keepAfter를 주면 그 달 이후에 예약된 단가 변경은 남깁니다.
 */
export function rateHistoryFrom(
  student: Student,
  from: string,
  rate: number,
  keepAfter?: string,
): RateVersion[] {
  const history: RateVersion[] = student.rateHistory?.length
    ? [...student.rateHistory]
    : [{ from: FIRST_MONTH, rate: student.hourlyRate || rate }];
  const before = history.filter((h) => h.from < from);
  const after = keepAfter ? history.filter((h) => h.from > keepAfter && h.from > from) : [];
  return [...before, { from, rate }, ...after].sort((a, b) => a.from.localeCompare(b.from));
}

/** from 달부터 untilMonth까지 단가가 rate와 다른 달이 있는지 */
export function rateDiffersBetween(student: Student, from: string, untilMonth: string, rate: number): boolean {
  if (from > untilMonth) return false;
  if (rateFor(student, from) !== rate) return true;
  return (student.rateHistory || []).some((h) => h.from > from && h.from <= untilMonth && h.rate !== rate);
}

/** 발송 안 한 이전 달에 지금과 다른(예전) 단가가 남아 있는지 */
export function hasStaleOpenRate(student: Student, thisMonth: string): boolean {
  return rateDiffersBetween(student, firstOpenMonth(student), thisMonth, rateFor(student, thisMonth));
}

export function isConfigured(student: Student): boolean {
  return Boolean(student.lessons || (student.schedules && student.schedules.length > 0)) &&
    Boolean(student.hourlyRate || (student.rateHistory && student.rateHistory.length > 0));
}

export function weeklyMinutes(lessons: WeeklyLessons | undefined): number {
  if (!lessons) return 0;
  return DAY_KEYS.reduce((sum, d) => sum + (lessons[d]?.minutes || 0), 0);
}

export function applyRounding(exact: number, rounding: Rounding): number {
  const r = Math.round(exact);
  if (rounding <= 1) return r;
  return Math.floor(r / rounding) * rounding;
}

export function defaultRateFor(type: SchoolType | undefined, rates: Record<SchoolType, number>): number {
  return type ? rates[type] : 0;
}

/** 한 학생의 한 달 정산 */
export function computeStudentMonth(
  student: Student,
  monthKey: string,
  opts: CalcOptions,
  depth = 0,
): StudentMonth {
  const record = student.months?.[monthKey] || EMPTY_RECORD;
  const ready = isConfigured(student);
  const rate = rateFor(student, monthKey);

  const monthEvents = (student.events || []).filter((e) => monthKeyOf(e.date) === monthKey);
  const deductions = new Map<string, LessonEvent[]>();
  const makeups: LessonEvent[] = [];
  for (const e of monthEvents) {
    if (e.type === 'makeup') {
      if (e.minutes > 0) makeups.push(e);
    } else {
      const list = deductions.get(e.date) || [];
      list.push(e);
      deductions.set(e.date, list);
    }
  }
  makeups.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  const sessions: SessionLine[] = [];
  let scheduledMinutes = 0;
  let absentMinutes = 0;
  let cancelMinutes = 0;

  for (const date of datesOfMonth(monthKey)) {
    const scheduled = scheduledMinutesOn(student, date);
    if (scheduled <= 0) continue;
    const events = deductions.get(date) || [];
    deductions.delete(date);

    // 같은 날 여러 기록이 있어도 그날 수업 시간을 넘게 빼지 않음
    let remaining = scheduled;
    let absent = 0;
    let cancel = 0;
    for (const e of events) {
      const want = e.full ? remaining : Math.min(e.minutes, remaining);
      if (want <= 0) continue;
      if (e.type === 'cancel') cancel += want;
      else absent += want;
      remaining -= want;
    }
    const deducted = absent + cancel;
    scheduledMinutes += scheduled;
    absentMinutes += absent;
    cancelMinutes += cancel;
    sessions.push({
      date,
      scheduledMinutes: scheduled,
      deductedMinutes: deducted,
      status:
        deducted === 0
          ? 'held'
          : deducted < scheduled
            ? 'partial'
            : cancel >= absent
              ? 'cancel'
              : 'absent',
      events,
    });
  }

  // 수업이 없는 날에 기록된 결석·휴강은 계산에서 제외 (화면에 경고 표시)
  const ignored: LessonEvent[] = [];
  deductions.forEach((list) => ignored.push(...list));
  ignored.sort((a, b) => a.date.localeCompare(b.date));

  const makeupMinutes = makeups.reduce((s, e) => s + e.minutes, 0);
  const billableMinutes = Math.max(0, scheduledMinutes - absentMinutes - cancelMinutes + makeupMinutes);

  // 보충에 따로 단가를 정했으면 그 보충만 그 단가로 계산
  const ownRate = makeups.filter((e) => hasOwnRate(e, rate));
  const ownMinutes = ownRate.reduce((s, e) => s + e.minutes, 0);
  const regularMinutes = Math.max(0, billableMinutes - ownMinutes);
  const priceLines: PriceLine[] = [
    { minutes: regularMinutes, rate, amount: (rate * regularMinutes) / 60 },
    ...ownRate.map((e) => ({ minutes: e.minutes, rate: e.rate!, amount: (e.rate! * e.minutes) / 60, makeup: e })),
  ];
  const exactTuition = priceLines.reduce((s, l) => s + l.amount, 0);
  const rounded = Math.round(exactTuition);
  const tuition = applyRounding(exactTuition, opts.rounding);

  const adjustments = record.adjustments || [];
  const adjustmentTotal = adjustments.reduce((s, a) => s + a.amount, 0);

  // 전월 차액: 지난달을 발송한 뒤 바뀐 금액
  let carryIn = 0;
  let carryFrom: StudentMonth['carryFrom'];
  const prevKey = shiftMonth(monthKey, -1);
  const prevIssued = student.months?.[prevKey]?.issued;
  if (prevIssued && depth < 24) {
    const prev = computeStudentMonth(student, prevKey, opts, depth + 1);
    carryIn = prev.total - prevIssued.total;
    if (carryIn !== 0) {
      carryFrom = {
        monthKey: prevKey,
        events: (student.events || []).filter(
          (e) => monthKeyOf(e.date) === prevKey && e.createdAt > prevIssued.issuedAt,
        ),
      };
    }
  }

  const total = ready ? tuition + adjustmentTotal + carryIn : 0;
  const issued = record.issued;
  const due = issued ? issued.total : total;

  return {
    student,
    monthKey,
    ready,
    rate,
    sessions,
    makeups,
    ignored,
    scheduledMinutes,
    absentMinutes,
    cancelMinutes,
    makeupMinutes,
    billableMinutes,
    priceLines,
    exactTuition,
    tuition: ready ? tuition : 0,
    roundingDiff: ready ? tuition - rounded : 0,
    adjustments,
    adjustmentTotal,
    carryIn,
    carryFrom,
    total,
    record,
    issued,
    changedAfterIssue: issued ? total - issued.total : 0,
    due,
    paid: Boolean(record.paidAt),
  };
}

/**
 * 학부모용 명세서: 발송한 달은 "발송 당시" 내용으로 보여주고,
 * 발송 뒤에 기록된 결석·보충은 따로(다음 달 정산) 보여줍니다.
 */
export function issuedView(
  student: Student,
  monthKey: string,
  opts: CalcOptions,
): { m: StudentMonth; late: LessonEvent[]; lateAmount: number } {
  const live = computeStudentMonth(student, monthKey, opts);
  const issued = live.issued;
  if (!issued) return { m: live, late: [], lateAmount: 0 };
  const late = (student.events || []).filter(
    (e) => monthKeyOf(e.date) === monthKey && e.createdAt > issued.issuedAt,
  );
  // lateAmount는 "발송 당시 화면 + 별도 변동" 형태로 보여줄 때만 사용.
  // 그 외에는 실시간 계산(m.changedAfterIssue 줄)으로 표시하므로 0.
  if (late.length === 0) return { m: live, late: [], lateAmount: 0 };
  const atIssue = computeStudentMonth(
    { ...student, events: (student.events || []).filter((e) => !late.includes(e)) },
    monthKey,
    opts,
  );
  // 발송 당시 상태가 정확히 재현될 때만 사용 (단가·시간표를 그 뒤에 바꿨다면 실시간 계산 + 차액 줄로 표시)
  if (atIssue.total !== issued.total) return { m: live, late: [], lateAmount: 0 };
  return { m: atIssue, late, lateAmount: live.changedAfterIssue };
}

export function snapshotOf(m: StudentMonth, issuedAt: string): IssuedSnapshot {
  return {
    issuedAt,
    minutes: m.billableMinutes,
    tuition: m.tuition,
    carryIn: m.carryIn,
    total: m.total,
  };
}

export function refreshIssuedSnapshots(student: Student, opts: CalcOptions): Student {
  let next = student;
  const issuedMonths = Object.entries(student.months || {})
    .filter(([, record]) => record.issued)
    .map(([monthKey]) => monthKey)
    .sort();
  for (const monthKey of issuedMonths) {
    const record = next.months?.[monthKey];
    if (!record?.issued) continue;
    const m = computeStudentMonth(next, monthKey, opts);
    next = {
      ...next,
      months: {
        ...(next.months || {}),
        [monthKey]: { ...record, issued: snapshotOf(m, record.issued.issuedAt) },
      },
    };
  }
  return next;
}

// ============================================================
// 학부모 기준 묶음 (같은 학생이 여러 과목을 들으면 한 장의 명세서로)
// ============================================================

export function familyKey(s: Student): string {
  return `${s.displayName.trim()}|${s.grade || s.className || ''}`;
}

export interface FamilyMonth {
  key: string;
  name: string;
  primary: Student;
  members: StudentMonth[];
  ready: boolean;
  billableMinutes: number;
  total: number;
  due: number;
  paid: boolean;
  partiallyPaid: boolean;
  issued: boolean;
  changedAfterIssue: number;
  absentCount: number;
  makeupCount: number;
}

export function groupFamilies(months: StudentMonth[]): FamilyMonth[] {
  const map = new Map<string, StudentMonth[]>();
  for (const m of months) {
    const k = familyKey(m.student);
    const list = map.get(k) || [];
    list.push(m);
    map.set(k, list);
  }
  const out: FamilyMonth[] = [];
  map.forEach((members, key) => {
    members.sort((a, b) => a.student.createdAt.localeCompare(b.student.createdAt));
    const paidCount = members.filter((m) => m.paid).length;
    out.push({
      key,
      name: members[0].student.displayName,
      primary: members[0].student,
      members,
      ready: members.every((m) => m.ready),
      billableMinutes: members.reduce((s, m) => s + m.billableMinutes, 0),
      total: members.reduce((s, m) => s + m.total, 0),
      due: members.reduce((s, m) => s + m.due, 0),
      paid: paidCount === members.length,
      partiallyPaid: paidCount > 0 && paidCount < members.length,
      issued: members.every((m) => Boolean(m.issued)),
      changedAfterIssue: members.reduce((s, m) => s + m.changedAfterIssue, 0),
      absentCount: members.reduce(
        (s, m) => s + m.sessions.filter((x) => x.deductedMinutes > 0).length,
        0,
      ),
      makeupCount: members.reduce((s, m) => s + m.makeups.length, 0),
    });
  });
  return out;
}

/** 청구서 번호: R-202612-AB12 */
export function receiptNo(primary: Student, monthKey: string): string {
  const tail = primary.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  return `R-${monthKey.replace('-', '')}-${tail}`;
}

/** 수업 기간이 해당 월과 겹치는지 */
export function inRangeForMonth(s: Student, monthKey: string): boolean {
  const first = `${monthKey}-01`;
  const last = `${monthKey}-31`;
  if (s.startDate && s.startDate > last) return false;
  if (s.endDate && s.endDate < first) return false;
  return true;
}

/**
 * 해당 월에 정산할 학생들의 계산 결과.
 * 수업이 끝난 학생도 그 달에 보충·정산 기록이나 전월 차액이 있으면 포함합니다.
 */
export function computeMonthAll(students: Student[], monthKey: string, opts: CalcOptions): StudentMonth[] {
  const out: StudentMonth[] = [];
  for (const s of students) {
    const m = computeStudentMonth(s, monthKey, opts);
    const include =
      inRangeForMonth(s, monthKey) ||
      m.carryIn !== 0 ||
      m.makeups.length > 0 ||
      Boolean(s.months?.[monthKey]);
    if (include) out.push(m);
  }
  return out;
}

export function isActiveOn(s: Student, dateKey: string): boolean {
  if (s.startDate && dateKey < s.startDate) return false;
  if (s.endDate && dateKey > s.endDate) return false;
  return true;
}
