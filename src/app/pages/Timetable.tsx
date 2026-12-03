import { useMemo, useState } from 'react';
import type { DayKey, SchoolType, Student } from '../types';
import { useStore } from '../data/store';
import { DAY_KEYS, DAY_LABEL, dayKeyOf, todayKey } from '../lib/dates';
import { duration, durationShort } from '../lib/format';
import { lessonsOn } from '../lib/tuition';
import { needsMigration } from '../lib/migration';
import { compareStudents } from '../lib/day';
import { Card, cx, PageHeader, SchoolBadge, Segmented } from '../components/kit';
import { StudentSheet } from '../components/StudentSheet';

export function Timetable() {
  const { students } = useStore();
  const [scope, setScope] = useState<'all' | SchoolType>('all');
  const [day, setDay] = useState<DayKey>(dayKeyOf(todayKey()));
  const [editing, setEditing] = useState<Student | undefined>();
  const today = todayKey();

  const columns = useMemo(() => {
    const active = students.filter(
      (s) => !needsMigration(s) && !(s.endDate && s.endDate < today) && (scope === 'all' || s.schoolType === scope),
    );
    return DAY_KEYS.map((k) => {
      const items = active
        .map((s) => ({ s, l: lessonsOn(s, today)[k] }))
        .filter((x) => x.l && x.l.minutes > 0)
        .sort((a, b) => {
          if (a.l!.start && b.l!.start) return a.l!.start.localeCompare(b.l!.start);
          if (a.l!.start) return -1;
          if (b.l!.start) return 1;
          return compareStudents(a.s, b.s);
        });
      return { k, items, minutes: items.reduce((m, x) => m + x.l!.minutes, 0) };
    });
  }, [students, scope, today]);

  const weekTotal = columns.reduce((s, c) => s + c.minutes, 0);

  return (
    <div className="space-y-4">
      <PageHeader title="주간 시간표" sub={`주 ${duration(weekTotal)} · 학생을 누르면 시간표를 수정할 수 있습니다`} />
      <Segmented
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: '전체' },
          { value: 'korean', label: '한국학교' },
          { value: 'international', label: '국제학교' },
        ]}
      />

      {/* 모바일: 요일 선택 */}
      <div className="grid grid-cols-7 gap-1 md:hidden">
        {columns.map((c) => (
          <button
            key={c.k}
            onClick={() => setDay(c.k)}
            className={cx(
              'rounded-xl py-2 text-center',
              day === c.k ? 'bg-stone-900 text-white' : 'bg-white text-stone-600',
            )}
          >
            <div className="text-sm font-extrabold">{DAY_LABEL[c.k]}</div>
            <div className={cx('text-[11px] font-bold', day === c.k ? 'text-white/70' : 'text-stone-400')}>{c.items.length}명</div>
          </button>
        ))}
      </div>
      <div className="md:hidden">
        {columns
          .filter((c) => c.k === day)
          .map((c) => (
            <Card key={c.k} className="divide-y divide-stone-100 overflow-hidden">
              {c.items.map(({ s, l }) => (
                <button key={s.id} onClick={() => setEditing(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50">
                  <div className="w-12 text-center text-sm font-extrabold tabular-nums">{l!.start || '–'}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">
                      {s.displayName} <span className="text-sm font-semibold text-stone-500">{s.subject}</span>
                    </div>
                    <div className="text-xs text-stone-500">{s.grade}</div>
                  </div>
                  <SchoolBadge type={s.schoolType} />
                  <span className="w-16 text-right text-sm font-bold tabular-nums">{duration(l!.minutes)}</span>
                </button>
              ))}
              {c.items.length === 0 && <div className="px-4 py-10 text-center text-sm text-stone-400">수업이 없습니다</div>}
              {c.items.length > 0 && (
                <div className="flex justify-between bg-stone-50 px-4 py-2.5 text-[13px] font-bold text-stone-600">
                  <span>{DAY_LABEL[c.k]}요일 합계</span>
                  <span className="tabular-nums">{duration(c.minutes)}</span>
                </div>
              )}
            </Card>
          ))}
      </div>

      {/* PC: 7열 */}
      <div className="hidden grid-cols-7 gap-2 md:grid">
        {columns.map((c) => (
          <div key={c.k} className="min-w-0">
            <div className="mb-1.5 flex items-baseline justify-between px-1">
              <span className={cx('text-sm font-extrabold', c.k === dayKeyOf(today) && 'text-[#B8860B]')}>{DAY_LABEL[c.k]}</span>
              <span className="text-[11px] font-bold text-stone-400">{c.items.length}명 · {durationShort(c.minutes)}</span>
            </div>
            <div className="space-y-1.5">
              {c.items.map(({ s, l }) => (
                <button
                  key={s.id}
                  onClick={() => setEditing(s)}
                  className={cx(
                    'w-full rounded-xl border-l-4 bg-white px-2.5 py-2 text-left shadow-sm hover:shadow',
                    s.schoolType === 'international' ? 'border-violet-400' : 'border-sky-400',
                  )}
                >
                  <div className="text-[11px] font-bold text-stone-400 tabular-nums">
                    {l!.start ? `${l!.start} · ` : ''}
                    {durationShort(l!.minutes)}
                  </div>
                  <div className="truncate text-sm font-bold">{s.displayName}</div>
                  <div className="truncate text-[11px] text-stone-500">
                    {s.grade} {s.subject}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <StudentSheet open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)} student={editing ? students.find((s) => s.id === editing.id) : undefined} />
    </div>
  );
}
