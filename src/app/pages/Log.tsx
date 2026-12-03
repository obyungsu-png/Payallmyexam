import { useMemo, useState } from 'react';
import { ListChecks, Plus } from 'lucide-react';
import type { LessonEvent, LessonEventType, SchoolType, Student } from '../types';
import { useStore } from '../data/store';
import { longDate, monthKeyOf, todayKey, toMonthKey } from '../lib/dates';
import { duration } from '../lib/format';
import { studentTagline } from '../lib/school';
import { Card, cx, Empty, MonthNav, PageHeader, Segmented } from '../components/kit';
import { EventSheet, EVENT_LABEL, type EventSheetProps } from '../components/EventSheet';

type Filter = 'all' | LessonEventType;

export function Log() {
  const { students, loading } = useStore();
  const [month, setMonth] = useState(toMonthKey(new Date()));
  const [filter, setFilter] = useState<Filter>('all');
  const [scope, setScope] = useState<'all' | SchoolType>('all');
  const [sheet, setSheet] = useState<Omit<EventSheetProps, 'open' | 'onOpenChange'> | null>(null);

  const all = useMemo(() => {
    const out: { student: Student; event: LessonEvent }[] = [];
    for (const s of students) {
      for (const e of s.events || []) if (monthKeyOf(e.date) === month) out.push({ student: s, event: e });
    }
    return out.sort((a, b) => b.event.date.localeCompare(a.event.date) || b.event.createdAt.localeCompare(a.event.createdAt));
  }, [students, month]);

  const scoped = all.filter((x) => scope === 'all' || x.student.schoolType === scope);
  const items = scoped.filter((x) => filter === 'all' || x.event.type === filter);
  const stat = (t: LessonEventType) => {
    const list = scoped.filter((x) => x.event.type === t);
    return { count: list.length, minutes: list.reduce((s, x) => s + x.event.minutes, 0) };
  };

  const byDate = new Map<string, typeof items>();
  items.forEach((x) => byDate.set(x.event.date, [...(byDate.get(x.event.date) || []), x]));

  return (
    <div className="space-y-4">
      <PageHeader title="결석 · 보충 기록" right={<MonthNav month={month} onChange={setMonth} />} />

      <div className="grid grid-cols-3 gap-2">
        {(['absent', 'cancel', 'makeup'] as const).map((t) => {
          const s = stat(t);
          return (
            <button
              key={t}
              onClick={() => setFilter(filter === t ? 'all' : t)}
              className={cx(
                'rounded-2xl border bg-white px-3 py-3 text-left',
                filter === t ? 'border-stone-900' : 'border-stone-200/70',
              )}
            >
              <div className={cx('text-xs font-bold', t === 'makeup' ? 'text-sky-700' : t === 'cancel' ? 'text-amber-700' : 'text-rose-600')}>
                {EVENT_LABEL[t]}
              </div>
              <div className="text-lg font-extrabold tabular-nums">{s.count}건</div>
              <div className="text-[11px] text-stone-500 tabular-nums">{duration(s.minutes)}</div>
            </button>
          );
        })}
      </div>

      <Segmented
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: '전체' },
          { value: 'korean', label: '한국학교' },
          { value: 'international', label: '국제학교' },
        ]}
      />

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-white" />
      ) : items.length === 0 ? (
        <Card>
          <Empty icon={<ListChecks className="h-12 w-12" />} title="기록이 없습니다">
            결석·휴강·보충이 생기면 "오늘" 화면이나 아래 + 버튼으로 기록하세요
          </Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {Array.from(byDate.entries()).map(([date, list]) => (
            <section key={date}>
              <div className={cx('mb-1.5 px-1 text-[13px] font-extrabold', date === todayKey() ? 'text-stone-900' : 'text-stone-500')}>
                {longDate(date)}
                {date === todayKey() && ' · 오늘'}
              </div>
              <Card className="divide-y divide-stone-100 overflow-hidden">
                {list.map(({ student, event }) => (
                  <button
                    key={event.id}
                    onClick={() => setSheet({ edit: { studentId: student.id, event } })}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-stone-50 active:bg-stone-100"
                  >
                    <span
                      className={cx(
                        'w-11 shrink-0 rounded-lg py-1 text-center text-xs font-extrabold',
                        event.type === 'makeup' && 'bg-sky-50 text-sky-700',
                        event.type === 'absent' && 'bg-rose-50 text-rose-600',
                        event.type === 'cancel' && 'bg-amber-50 text-amber-700',
                      )}
                    >
                      {EVENT_LABEL[event.type]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">
                        {student.displayName} <span className="text-sm font-semibold text-stone-500">{student.subject}</span>
                      </div>
                      <div className="truncate text-xs text-stone-500">{[studentTagline(student), event.memo].filter(Boolean).join(' · ')}</div>
                    </div>
                    <span className={cx('text-sm font-extrabold tabular-nums', event.type === 'makeup' ? 'text-sky-700' : 'text-stone-700')}>
                      {event.type === 'makeup' ? '+' : '−'}
                      {duration(event.minutes)}
                    </span>
                  </button>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}

      <button
        onClick={() => setSheet({ date: monthKeyOf(todayKey()) === month ? todayKey() : `${month}-01`, type: 'makeup' })}
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 inline-flex h-14 items-center gap-2 rounded-full bg-stone-900 px-5 text-[15px] font-extrabold text-white shadow-xl shadow-stone-900/20 md:static md:h-12 md:shadow-none"
      >
        <Plus className="h-5 w-5" /> 기록 추가
      </button>

      <EventSheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} {...(sheet || {})} />
    </div>
  );
}
