import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Plus, Search, Users } from 'lucide-react';
import type { SchoolType, Student } from '../types';
import { useStore } from '../data/store';
import { DAY_KEYS, DAY_LABEL, dotDate, todayKey, toMonthKey } from '../lib/dates';
import { duration, durationShort, won } from '../lib/format';
import { gradeLabel, gradeOrder, schoolOrder, SCHOOL_LABEL } from '../lib/school';
import { lessonsOn, rateFor, weeklyMinutes } from '../lib/tuition';
import { needsMigration } from '../lib/migration';
import { compareStudents } from '../lib/day';
import { Button, Card, cx, Empty, PageHeader, SchoolBadge, Segmented } from '../components/kit';
import { StudentSheet } from '../components/StudentSheet';

type Scope = 'all' | SchoolType;

export function Students() {
  const { students, settings, loading } = useStore();
  const [scope, setScope] = useState<Scope>('all');
  const [status, setStatus] = useState<'active' | 'ended'>('active');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Student | undefined>();
  const [open, setOpen] = useState(false);
  const today = todayKey();
  const month = toMonthKey(new Date());

  const converted = students.filter((s) => !needsMigration(s));
  const unconverted = students.length - converted.length;
  const isEnded = (s: Student) => Boolean(s.endDate && s.endDate < today);
  const activeCount = converted.filter((s) => !isEnded(s)).length;
  const endedCount = converted.length - activeCount;

  const list = useMemo(() => {
    const q = query.trim();
    return converted
      .filter((s) => (status === 'ended' ? isEnded(s) : !isEnded(s)))
      .filter((s) => scope === 'all' || s.schoolType === scope)
      .filter(
        (s) =>
          !q ||
          s.displayName.includes(q) ||
          s.subject.includes(q) ||
          (s.grade || '').toLowerCase().includes(q.toLowerCase()) ||
          (s.schoolName || '').includes(q) ||
          (s.className || '').includes(q),
      )
      .sort(compareStudents);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [converted, scope, status, query]);

  // 학교 → 학년 묶음
  const groups = useMemo(() => {
    const map = new Map<string, { type?: SchoolType; grade?: string; items: Student[] }>();
    for (const s of list) {
      const key = `${s.schoolType || 'z'}|${s.grade || ''}`;
      const g = map.get(key) || { type: s.schoolType, grade: s.grade, items: [] };
      g.items.push(s);
      map.set(key, g);
    }
    return Array.from(map.values()).sort(
      (a, b) => schoolOrder(a.type) - schoolOrder(b.type) || gradeOrder(a.grade) - gradeOrder(b.grade),
    );
  }, [list]);

  const openStudent = (s?: Student) => {
    setEditing(s);
    setOpen(true);
  };

  const count = (t: SchoolType) => converted.filter((s) => !isEnded(s) && s.schoolType === t).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="학생"
        sub={`수업 중 ${activeCount}명 · 한국학교 ${count('korean')} · 국제학교 ${count('international')}`}
        right={
          <Button variant="dark" onClick={() => openStudent()} className="hidden md:inline-flex">
            <Plus className="h-4 w-4" /> 학생 등록
          </Button>
        }
      />

      {unconverted > 0 && (
        <Link to="/students/convert" className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="flex-1 text-sm">
            <b>기존 학생 {unconverted}명</b>은 회당 금액으로 저장되어 있습니다. 시간제로 전환해주세요.
          </div>
          <span className="text-sm font-bold">전환하기</span>
        </Link>
      )}

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'all', label: '전체' },
            { value: 'korean', label: '한국학교' },
            { value: 'international', label: '국제학교' },
          ]}
        />
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름, 학년, 학교, 반 검색"
            className="h-11 w-full rounded-xl border border-stone-200 bg-white pr-3 pl-10 text-base outline-none focus:border-stone-900"
          />
        </div>
        <Segmented
          size="sm"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'active', label: `수업 중 ${activeCount}` },
            { value: 'ended', label: `종료 ${endedCount}` },
          ]}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <Card>
          <Empty icon={<Users className="h-12 w-12" />} title={status === 'ended' ? '수업을 종료한 학생이 없습니다' : '학생이 없습니다'}>
            {status === 'active' && '오른쪽 아래 + 버튼으로 학생을 등록하세요'}
          </Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const weekly = g.items.reduce((s, x) => s + weeklyMinutes(lessonsOn(x, today)), 0);
            return (
              <section key={`${g.type}|${g.grade}`}>
                <div className="mb-1.5 flex items-center gap-2 px-1">
                  <SchoolBadge type={g.type} />
                  <h2 className="text-[15px] font-extrabold">{gradeLabel(g.grade)}</h2>
                  <span className="text-[13px] text-stone-500">
                    {g.items.length}명 · 주 {duration(weekly)}
                  </span>
                </div>
                <Card className="divide-y divide-stone-100 overflow-hidden">
                  {g.items.map((s) => (
                    <StudentRow key={s.id} s={s} month={month} defaultRate={s.schoolType ? settings.defaultRates[s.schoolType] : 0} onClick={() => openStudent(s)} />
                  ))}
                </Card>
              </section>
            );
          })}
        </div>
      )}

      <button
        onClick={() => openStudent()}
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 inline-flex h-14 items-center gap-2 rounded-full bg-stone-900 px-5 text-[15px] font-extrabold text-white shadow-xl shadow-stone-900/20 md:hidden"
      >
        <Plus className="h-5 w-5" /> 학생
      </button>

      <StudentSheet open={open} onOpenChange={setOpen} student={editing ? students.find((s) => s.id === editing.id) : undefined} />
    </div>
  );
}

function StudentRow({ s, month, defaultRate, onClick }: { s: Student; month: string; defaultRate: number; onClick: () => void }) {
  const lessons = lessonsOn(s, todayKey());
  const rate = rateFor(s, month);
  const custom = rate !== defaultRate;
  const days = DAY_KEYS.filter((k) => lessons[k]);
  const ended = Boolean(s.endDate);
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-stone-50 active:bg-stone-100">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-bold">{s.displayName}</span>
          <span className="text-sm font-semibold text-stone-500">{s.subject}</span>
          {s.schoolName && <span className="truncate text-xs text-stone-400">· {s.schoolName}</span>}
          {s.className && s.className !== s.schoolName && s.className !== s.grade && (
            <span className="truncate text-xs text-stone-400">· {s.className}</span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {days.length === 0 && <span className="text-xs text-stone-400">정규 수업 없음 (보충만)</span>}
          {days.map((k) => (
            <span key={k} className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[11px] font-bold text-stone-600 tabular-nums">
              {DAY_LABEL[k]} {lessons[k]!.start ? `${lessons[k]!.start} ` : ''}
              {durationShort(lessons[k]!.minutes)}
            </span>
          ))}
          {ended && (
            <span className="rounded-md bg-stone-800 px-1.5 py-0.5 text-[11px] font-bold text-white">{dotDate(s.endDate!)} 종료</span>
          )}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className={cx('text-sm font-extrabold tabular-nums', custom && 'text-violet-700')}>{won(rate)}</div>
        <div className="text-[11px] text-stone-400">{custom ? '예외 단가' : `${s.schoolType ? SCHOOL_LABEL[s.schoolType] : ''} 기본`}</div>
      </div>
    </button>
  );
}
