import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BellRing,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  ChevronRight as Arrow,
  CornerDownLeft,
  Plus,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import { useStore } from '../data/store';
import type { LessonEvent } from '../types';
import {
  diffDays,
  longDate,
  monthKeyOf,
  sendDateOf,
  shiftDate,
  shiftMonth,
  shortDate,
  todayKey,
  toMonthKey,
} from '../lib/dates';
import { duration, durationShort, uid, won } from '../lib/format';
import { lessonsOnDate, makeupsOnDate, typicalMinutes, type DayLesson } from '../lib/day';
import { computeMonthAll, groupFamilies } from '../lib/tuition';
import { needsMigration } from '../lib/migration';
import { parseQuick } from '../lib/quick';
import { SCHOOL_LABEL, studentTagline } from '../lib/school';
import { Button, Card, cx, Empty, SchoolBadge, Segmented, Sheet } from '../components/kit';
import { EventSheet, EVENT_LABEL, type EventSheetProps } from '../components/EventSheet';

export function Today() {
  const { students, settings, calc, loading, addEvent, removeEvent, mutateMany } = useStore();
  const [date, setDate] = useState(todayKey());
  const [sheet, setSheet] = useState<Omit<EventSheetProps, 'open' | 'onOpenChange'> | null>(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [quick, setQuick] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  const lessons = useMemo(() => lessonsOnDate(students, date), [students, date]);
  const makeups = useMemo(() => makeupsOnDate(students, date), [students, date]);
  const unconverted = students.filter(needsMigration).length;
  const isToday = date === todayKey();

  // 발송일 카드
  const month = toMonthKey(new Date());
  const sendDate = sendDateOf(month, settings.sendOffsetDays);
  const dday = diffDays(todayKey(), sendDate);
  const families = useMemo(() => groupFamilies(computeMonthAll(students, month, calc)), [students, month, calc]);
  const expected = families.reduce((s, f) => s + f.total, 0);
  const notIssued = families.filter((f) => !f.issued && f.ready).length;

  // 입금 대기: 발송했는데 아직 입금 확인이 안 된 집 (지난달 + 이번 달)
  const prevMonth = shiftMonth(month, -1);
  const unpaid = useMemo(() => {
    const list = [prevMonth, month].flatMap((mk) =>
      groupFamilies(computeMonthAll(students, mk, calc))
        .filter((f) => f.issued && !f.paid && f.due > 0)
        .map((f) => ({ monthKey: mk, f })),
    );
    return {
      count: list.length,
      amount: list.reduce((s, x) => s + x.f.due, 0),
      oldest: list[0]?.monthKey,
      prevCount: list.filter((x) => x.monthKey === prevMonth).length,
    };
  }, [students, month, prevMonth, calc]);

  const absentCount = lessons.filter((l) => l.deducted > 0).length;

  const markAbsent = async (l: DayLesson) => {
    const event: LessonEvent = {
      id: uid(),
      date,
      type: 'absent',
      full: true,
      minutes: l.minutes,
      createdAt: new Date().toISOString(),
    };
    const ok = await addEvent(l.student.id, event);
    if (ok)
      toast.success(`${l.student.displayName} ${shortDate(date)} 결석 (−${duration(l.minutes)})`, {
        action: { label: '되돌리기', onClick: () => removeEvent(l.student.id, event.id) },
      });
  };

  const undoDeductions = async (l: DayLesson) => {
    const ids = l.deductions.map((e) => e.id);
    const ok = await mutateMany([l.student.id], (s) => ({
      events: (s.events || []).filter((e) => !ids.includes(e.id)),
    }));
    if (ok)
      toast.success(`${l.student.displayName} ${shortDate(date)} 출석으로 변경`, {
        action: {
          label: '되돌리기',
          onClick: () => mutateMany([l.student.id], (s) => ({ events: [...(s.events || []), ...l.deductions] })),
        },
      });
  };

  const submitQuick = async () => {
    const r = parseQuick(quick, students, date);
    if (!r.ok) {
      setQuickError(r.error);
      return;
    }
    setQuickError(null);
    const event: LessonEvent = {
      id: uid(),
      date: r.date,
      type: r.type,
      full: r.type === 'makeup' ? undefined : r.full,
      minutes: r.type === 'makeup' && !r.minutes ? typicalMinutes(r.student) : r.minutes,
      memo: r.memo,
      createdAt: new Date().toISOString(),
    };
    setQuick('');
    const ok = await addEvent(r.student.id, event);
    if (ok)
      toast.success(
        `${r.student.displayName}(${r.student.subject}) ${shortDate(event.date)} ${EVENT_LABEL[event.type]} ${duration(event.minutes)}`,
        { action: { label: '되돌리기', onClick: () => removeEvent(r.student.id, event.id) } },
      );
  };

  return (
    <div className="space-y-4">
      {/* 날짜 */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-stone-500">{isToday ? '오늘' : date < todayKey() ? '지난 날짜' : '다가올 날짜'}</div>
          <h1 className="text-[22px] leading-tight font-extrabold tracking-tight md:text-2xl">{longDate(date)}</h1>
        </div>
        <button onClick={() => setDate(shiftDate(date, -1))} className="rounded-full p-2.5 text-stone-500 hover:bg-stone-200/60" aria-label="이전 날">
          <ChevronLeft className="h-5 w-5" />
        </button>
        {!isToday && (
          <button onClick={() => setDate(todayKey())} className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-bold text-white">
            오늘
          </button>
        )}
        <label className="relative rounded-full px-1 text-xs font-bold text-stone-500">
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 opacity-0"
            aria-label="날짜 선택"
          />
          달력
        </label>
        <button onClick={() => setDate(shiftDate(date, 1))} className="rounded-full p-2.5 text-stone-500 hover:bg-stone-200/60" aria-label="다음 날">
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* 발송일 */}
      <Link
        to="/billing"
        className={cx(
          'flex items-center gap-3 rounded-2xl px-4 py-3.5',
          dday <= 0 && notIssued > 0 ? 'bg-[#F5C518] text-stone-900' : 'bg-stone-900 text-white',
        )}
      >
        <BellRing className="h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold">
            {dday > 0
              ? `${Number(month.slice(5))}월 수업료 발송 ${shortDate(sendDate)} · D-${dday}`
              : dday === 0
                ? `오늘은 ${Number(month.slice(5))}월 수업료 발송일입니다`
                : `${Number(month.slice(5))}월 수업료 발송일이 지났습니다`}
          </div>
          <div className={cx('text-xs', dday <= 0 && notIssued > 0 ? 'text-stone-800' : 'text-white/70')}>
            예상 합계 {won(expected)}
            {notIssued > 0 ? ` · 미발송 ${notIssued}명` : families.length > 0 ? ' · 모두 발송' : ''}
          </div>
        </div>
        <Arrow className="h-4 w-4 opacity-70" />
      </Link>

      {unpaid.count > 0 && (
        <Link
          to={`/billing?month=${unpaid.oldest}&status=unpaid`}
          className="flex items-center gap-3 rounded-2xl border border-stone-200/70 bg-white px-4 py-3.5"
        >
          <Wallet className="h-5 w-5 shrink-0 text-stone-500" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold">입금 확인 대기 {unpaid.count}건</div>
            <div className="text-xs text-stone-500">
              {won(unpaid.amount)}
              {unpaid.prevCount > 0 && ` · ${Number(prevMonth.slice(5))}월분 ${unpaid.prevCount}건 포함`}
            </div>
          </div>
          <Arrow className="h-4 w-4 text-stone-400" />
        </Link>
      )}

      {unconverted > 0 && (
        <Link to="/students/convert" className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="flex-1 text-sm">
            <b>기존 학생 {unconverted}명</b>을 시간제로 전환해야 출결·정산에 나타납니다.
          </div>
          <span className="text-sm font-bold">전환하기</span>
        </Link>
      )}

      {/* 빠른 입력 */}
      <Card className="p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuick();
          }}
          className="flex gap-2"
        >
          <input
            value={quick}
            onChange={(e) => {
              setQuick(e.target.value);
              setQuickError(null);
            }}
            placeholder="빠른 입력: 김민준 결석 · 김민준 보충 1.5"
            className="h-11 min-w-0 flex-1 rounded-xl bg-stone-100 px-3.5 text-base outline-none placeholder:text-stone-400 focus:bg-white focus:ring-2 focus:ring-stone-900"
            enterKeyHint="done"
          />
          <button type="submit" className="flex h-11 w-11 items-center justify-center rounded-xl bg-stone-900 text-white" aria-label="입력">
            <CornerDownLeft className="h-4 w-4" />
          </button>
        </form>
        {quickError ? (
          <div className="mt-2 px-1 text-[13px] font-semibold text-rose-600">{quickError}</div>
        ) : (
          <div className="mt-2 px-1 text-xs text-stone-400">
            날짜를 안 쓰면 {shortDate(date)}로 기록 · 예) 김민준 지각 30분 / 김민준 12/5 보충 2시간 시험대비
          </div>
        )}
      </Card>

      {/* 정규 수업 */}
      <section>
        <div className="mb-2 flex items-end justify-between px-1">
          <h2 className="text-base font-extrabold">
            정규 수업 <span className="text-stone-400">{lessons.length}</span>
            {absentCount > 0 && <span className="ml-2 text-sm font-bold text-rose-500">빠짐 {absentCount}</span>}
          </h2>
          {lessons.length > 0 && (
            <button onClick={() => setHolidayOpen(true)} className="inline-flex items-center gap-1 text-[13px] font-bold text-stone-500">
              <CalendarOff className="h-4 w-4" /> 이 날 휴강
            </button>
          )}
        </div>
        <Card className="divide-y divide-stone-100 overflow-hidden">
          {loading ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-stone-100" />
              ))}
            </div>
          ) : lessons.length === 0 ? (
            <Empty title="이 날은 정규 수업이 없습니다">보충 수업은 아래 버튼으로 기록하세요</Empty>
          ) : (
            lessons.map((l) => (
              <LessonRow
                key={l.student.id}
                l={l}
                onAbsent={() => markAbsent(l)}
                onUndo={() => undoDeductions(l)}
                onMore={() =>
                  l.deductions.length === 1
                    ? setSheet({ edit: { studentId: l.student.id, event: l.deductions[0] } })
                    : setSheet({ studentId: l.student.id, date, type: 'absent' })
                }
              />
            ))
          )}
        </Card>
      </section>

      {/* 보충 */}
      <section>
        <div className="mb-2 flex items-end justify-between px-1">
          <h2 className="text-base font-extrabold">
            보충 수업 <span className="text-stone-400">{makeups.length}</span>
          </h2>
        </div>
        <Card className="divide-y divide-stone-100 overflow-hidden">
          {makeups.map(({ student, event }) => (
            <button
              key={event.id}
              onClick={() => setSheet({ edit: { studentId: student.id, event } })}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-stone-50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sm font-black text-sky-700">+</span>
              <div className="min-w-0 flex-1">
                <div className="font-bold">
                  {student.displayName} <span className="text-sm font-semibold text-stone-500">{student.subject}</span>
                </div>
                <div className="truncate text-xs text-stone-500">{[studentTagline(student), event.memo].filter(Boolean).join(' · ')}</div>
              </div>
              <span className="text-sm font-extrabold text-sky-700 tabular-nums">+{duration(event.minutes)}</span>
            </button>
          ))}
          <button
            onClick={() => setSheet({ date, type: 'makeup' })}
            className="flex w-full items-center justify-center gap-1.5 px-4 py-4 text-sm font-bold text-stone-600 active:bg-stone-50"
          >
            <Plus className="h-4 w-4" /> 보충 수업 추가
          </button>
        </Card>
      </section>

      {/* 모바일 플로팅 버튼 */}
      <button
        onClick={() => setSheet({ date, type: 'makeup' })}
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 inline-flex h-14 items-center gap-2 rounded-full bg-stone-900 px-5 text-[15px] font-extrabold text-white shadow-xl shadow-stone-900/20 md:hidden"
      >
        <Plus className="h-5 w-5" /> 기록
      </button>

      <EventSheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} {...(sheet || {})} />
      <HolidaySheet
        open={holidayOpen}
        onOpenChange={setHolidayOpen}
        date={date}
        lessons={lessons}
        onApply={async (targets, memo) => {
          const now = new Date().toISOString();
          const byId = new Map(targets.map((l) => [l.student.id, uid()]));
          const ok = await mutateMany(Array.from(byId.keys()), (s) => {
            const id = byId.get(s.id)!;
            if ((s.events || []).some((e) => e.id === id)) return null;
            return {
              events: [
                ...(s.events || []),
                { id, date, type: 'cancel', full: true, minutes: 0, memo: memo || '휴강', createdAt: now },
              ],
            };
          });
          if (ok)
            toast.success(`${shortDate(date)} ${targets.length}명 휴강 처리`, {
              action: {
                label: '되돌리기',
                onClick: () =>
                  mutateMany(Array.from(byId.keys()), (s) => ({
                    events: (s.events || []).filter((e) => e.id !== byId.get(s.id)),
                  })),
              },
            });
        }}
      />
    </div>
  );
}

function LessonRow({
  l,
  onAbsent,
  onUndo,
  onMore,
}: {
  l: DayLesson;
  onAbsent: () => void;
  onUndo: () => void;
  onMore: () => void;
}) {
  const s = l.student;
  const off = l.deducted > 0;
  const memo = l.deductions.map((e) => e.memo).filter(Boolean).join(', ');
  return (
    <div className={cx('flex items-center gap-3 px-4 py-3', off && 'bg-rose-50/50')}>
      <button onClick={onMore} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="w-11 shrink-0 text-center">
          {l.start ? (
            <div className="text-[13px] font-extrabold text-stone-700 tabular-nums">{l.start}</div>
          ) : (
            <SchoolBadge type={s.schoolType} />
          )}
          <div className="mt-0.5 text-[11px] font-semibold text-stone-400">{durationShort(l.minutes)}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className={cx('truncate font-bold', off && l.status !== 'partial' && 'text-stone-400 line-through')}>
            {s.displayName} <span className="text-sm font-semibold text-stone-500 no-underline">{s.subject}</span>
          </div>
          <div className="truncate text-xs text-stone-500">
            {off ? (
              <span className={cx('font-bold', l.status === 'cancel' ? 'text-amber-600' : 'text-rose-600')}>
                {l.status === 'partial' ? '일부 결석' : l.status === 'cancel' ? '휴강' : '결석'} −{duration(l.deducted)}
                {memo && ` · ${memo}`}
              </span>
            ) : (
              [s.grade, s.schoolName || (s.schoolType ? SCHOOL_LABEL[s.schoolType] : '')].filter(Boolean).join(' · ')
            )}
          </div>
        </div>
      </button>
      {off ? (
        <button
          onClick={onUndo}
          className="inline-flex h-10 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 text-[13px] font-bold text-stone-600"
        >
          <RotateCcw className="h-3.5 w-3.5" /> 출석
        </button>
      ) : (
        <button
          onClick={onAbsent}
          className="h-10 rounded-xl border border-rose-200 bg-white px-4 text-[13px] font-extrabold text-rose-600 active:bg-rose-500 active:text-white"
        >
          결석
        </button>
      )}
    </div>
  );
}

function HolidaySheet({
  open,
  onOpenChange,
  date,
  lessons,
  onApply,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  date: string;
  lessons: DayLesson[];
  onApply: (targets: DayLesson[], memo: string) => void;
}) {
  const [scope, setScope] = useState<'all' | 'korean' | 'international'>('all');
  const [memo, setMemo] = useState('공휴일');
  const targets = lessons.filter((l) => l.deducted === 0 && (scope === 'all' || l.student.schoolType === scope));
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${shortDate(date)} 휴강 처리`}
      description="선택한 학생들의 이날 수업을 한 번에 차감합니다"
      footer={
        <Button
          variant="dark"
          size="lg"
          className="w-full"
          disabled={targets.length === 0}
          onClick={() => {
            onOpenChange(false);
            onApply(targets, memo);
          }}
        >
          {targets.length}명 휴강 처리
        </Button>
      }
    >
      <div className="space-y-4">
        <Segmented
          full
          value={scope}
          onChange={setScope}
          options={[
            { value: 'all', label: '전체' },
            { value: 'korean', label: '한국학교' },
            { value: 'international', label: '국제학교' },
          ]}
        />
        <div className="flex flex-wrap gap-1.5">
          {['공휴일', '명절', '학원 사정', '선생님 사정', '학교 시험 기간'].map((m) => (
            <button
              key={m}
              onClick={() => setMemo(m)}
              className={cx('rounded-lg px-2.5 py-1.5 text-[13px] font-semibold', memo === m ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600')}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200">
          {targets.map((l) => (
            <div key={l.student.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
              <SchoolBadge type={l.student.schoolType} />
              <b>{l.student.displayName}</b>
              <span className="text-stone-500">{l.student.subject}</span>
              <span className="ml-auto text-stone-500 tabular-nums">−{duration(l.minutes)}</span>
            </div>
          ))}
          {targets.length === 0 && <div className="px-4 py-6 text-center text-sm text-stone-400">대상 학생이 없습니다</div>}
        </div>
        <p className="text-xs text-stone-500">이미 결석으로 기록된 학생은 제외됩니다. {monthKeyOf(date).slice(5)}월 수업료에서 자동으로 빠집니다.</p>
      </div>
    </Sheet>
  );
}
