import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Minus, Plus } from 'lucide-react';
import type { AttendanceRecord, DayKey, SchoolType, Student, WeeklySchedule } from '../types';
import { useStore } from '../data/store';
import { DAY_KEYS, DAY_LABEL } from '../lib/dates';
import { duration, won } from '../lib/format';
import { gradesFor } from '../lib/school';
import { legacyAbsenceEvents, needsMigration, suggestMigration, type MigrationDraft } from '../lib/migration';
import { fetchLegacyAttendance, fetchLegacySchedules } from '../utils/storage';
import { AmountInput, Button, Card, cx, PageHeader, Segmented } from '../components/kit';

export function Convert() {
  const { students, settings, mutateMany, loading } = useStore();
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<WeeklySchedule | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MigrationDraft>>({});
  const [saving, setSaving] = useState(false);

  const targets = useMemo(() => students.filter(needsMigration).sort((a, b) => (a.className || '').localeCompare(b.className || '', 'ko')), [students]);

  useEffect(() => {
    Promise.all([fetchLegacySchedules(), fetchLegacyAttendance()])
      .then(([s, a]) => {
        setSchedules(s);
        setAttendance(a);
      })
      .catch(() => {
        setSchedules({});
        toast.error('이전 시간표를 불러오지 못했습니다');
      });
  }, []);

  useEffect(() => {
    if (!schedules) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const s of targets) {
        if (!next[s.id]) {
          const d = suggestMigration(s, schedules[s.id], settings.defaultRates);
          d.legacyAbsences = attendance.filter((a) => a.studentId === s.id && a.status === 'absent').length;
          next[s.id] = d;
        }
      }
      return next;
    });
  }, [schedules, attendance, targets, settings.defaultRates]);

  const update = (id: string, patch: Partial<MigrationDraft>) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const ready = targets.filter((s) => drafts[s.id]?.schoolType);

  const saveAll = async () => {
    if (ready.length === 0) return;
    setSaving(true);
    const patches = new Map<string, Partial<Student>>();
    for (const s of ready) {
      const d = drafts[s.id];
      const events = [
        ...(s.events || []),
        ...legacyAbsenceEvents(s.id, attendance, d.lessons).filter((e) => !(s.events || []).some((x) => x.id === e.id)),
      ];
      patches.set(s.id, {
        schoolType: d.schoolType,
        schoolName: d.schoolName || undefined,
        grade: d.grade || undefined,
        lessons: d.lessons,
        hourlyRate: d.hourlyRate,
        customRate: d.customRate,
        events,
      });
    }
    const ok = await mutateMany(Array.from(patches.keys()), (s) => (needsMigration(s) ? patches.get(s.id) || null : null));
    setSaving(false);
    if (ok) {
      toast.success(`${patches.size}명을 시간제로 전환했습니다`);
      if (patches.size === targets.length) navigate('/students');
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <Link to="/students" className="inline-flex items-center gap-1 text-sm font-bold text-stone-500">
        <ArrowLeft className="h-4 w-4" /> 학생
      </Link>
      <PageHeader title="시간제 전환" sub="기존 회당 금액을 시간당 단가 기준으로 바꿉니다" />

      <Card className="space-y-2 p-4 text-sm text-stone-600">
        <p>
          기존 회당 금액(천원 단위)을 <b>시간당 100,000원</b> 기준으로 나눠 수업 시간을 추정했습니다. 예) 회당 150 → 1시간 30분
        </p>
        <p>
          새 단가: 한국학교 <b>{won(settings.defaultRates.korean)}</b>, 국제학교 <b>{won(settings.defaultRates.international)}</b> / 시간. 예외 학생은 단가를
          직접 바꿔주세요.
        </p>
        <p className="text-amber-700">
          <b>확인 필요</b> 표시가 있는 학생은 학년이나 수업 시간을 꼭 확인해주세요. 이전 출결의 결석 기록도 함께 옮겨집니다.
        </p>
      </Card>

      {loading || !schedules ? (
        <div className="h-40 animate-pulse rounded-2xl bg-white" />
      ) : targets.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-500" />
          <div className="text-base font-bold">모든 학생이 시간제로 전환되었습니다</div>
          <Link to="/students" className="text-sm font-bold underline">
            학생 목록 보기
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {targets.map((s) => {
            const d = drafts[s.id];
            if (!d) return null;
            return <ConvertCard key={s.id} s={s} d={d} onChange={(p) => update(s.id, p)} defaultRates={settings.defaultRates} />;
          })}
        </div>
      )}

      {targets.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:bottom-0">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <div className="flex-1 text-sm text-stone-600">
              {ready.length}/{targets.length}명 준비됨
            </div>
            <Button variant="dark" size="lg" onClick={saveAll} disabled={saving || ready.length === 0}>
              {saving ? '저장 중…' : `${ready.length}명 전환 저장`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ConvertCard({
  s,
  d,
  onChange,
  defaultRates,
}: {
  s: Student;
  d: MigrationDraft;
  onChange: (p: Partial<MigrationDraft>) => void;
  defaultRates: Record<SchoolType, number>;
}) {
  const days = DAY_KEYS.filter((k) => d.lessons[k]);
  const setMinutes = (k: DayKey, m: number) => onChange({ lessons: { ...d.lessons, [k]: { minutes: Math.max(10, m) } } });
  const checks = [
    ...(d.schoolType ? [] : ['학교']),
    ...(d.grade ? [] : ['학년']),
    ...d.needsCheck.filter((c) => c === '수업 시간' || c === '요일'),
  ];
  return (
    <Card className={cx('space-y-3 p-4', checks.length > 0 && 'border-amber-300')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-extrabold">{s.displayName}</span>
        <span className="text-sm text-stone-500">{s.subject}</span>
        {s.className && <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-bold text-stone-600">기존 반 {s.className}</span>}
        {checks.length > 0 && (
          <span className="ml-auto rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">확인 필요: {checks.join(', ')}</span>
        )}
      </div>

      <Segmented
        full
        size="sm"
        value={d.schoolType || ('' as SchoolType)}
        onChange={(v) =>
          onChange({
            schoolType: v,
            grade: gradesFor(v).includes(d.grade || '') ? d.grade : undefined,
            hourlyRate: d.customRate ? d.hourlyRate : defaultRates[v],
          })
        }
        options={[
          { value: 'korean', label: '한국학교' },
          { value: 'international', label: '국제학교' },
        ]}
      />

      <div className="flex flex-wrap gap-1">
        {gradesFor(d.schoolType).map((g) => (
          <button
            key={g}
            onClick={() => onChange({ grade: g })}
            className={cx(
              'h-8 min-w-[40px] rounded-lg border px-2 text-xs font-bold',
              d.grade === g ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 text-stone-500',
            )}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        {days.map((k) => {
          const legacy = d.legacyPerSession[k] || 0;
          const now = Math.round((d.hourlyRate * d.lessons[k]!.minutes) / 60);
          return (
            <div key={k} className="flex items-center gap-2 rounded-xl bg-stone-50 px-3 py-2">
              <span className="w-5 text-sm font-extrabold">{DAY_LABEL[k]}</span>
              <button onClick={() => setMinutes(k, d.lessons[k]!.minutes - 10)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white" aria-label="10분 줄이기">
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-[78px] text-center text-sm font-extrabold tabular-nums">{duration(d.lessons[k]!.minutes)}</span>
              <button onClick={() => setMinutes(k, d.lessons[k]!.minutes + 10)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white" aria-label="10분 늘리기">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <span className="ml-auto text-right text-xs tabular-nums">
                <span className="text-stone-400">회당 {won(legacy)} → </span>
                <b className={cx(now > legacy ? 'text-rose-600' : now < legacy ? 'text-sky-700' : 'text-stone-800')}>{won(now)}</b>
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-bold text-stone-600">
          <input
            type="checkbox"
            checked={d.customRate}
            onChange={(e) =>
              onChange({
                customRate: e.target.checked,
                hourlyRate: e.target.checked ? d.hourlyRate : d.schoolType ? defaultRates[d.schoolType] : d.hourlyRate,
              })
            }
            className="h-5 w-5 accent-stone-900"
          />
          예외 단가
        </label>
        {d.customRate ? (
          <AmountInput className="w-44" value={d.hourlyRate} onChange={(v) => onChange({ hourlyRate: v || 0 })} />
        ) : (
          <span className="text-sm text-stone-500">시간당 {won(d.hourlyRate)}</span>
        )}
        {d.legacyAbsences > 0 && <span className="ml-auto text-xs text-stone-500">이전 결석 {d.legacyAbsences}건 함께 옮김</span>}
      </div>
    </Card>
  );
}
