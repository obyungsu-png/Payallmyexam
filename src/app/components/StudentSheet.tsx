import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Minus, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react';
import type { DayKey, SchoolType, Student, WeeklyLessons } from '../types';
import { useStore } from '../data/store';
import { DAY_KEYS, DAY_LABEL, monthLabel, shiftMonth, todayKey, toMonthKey, dotDate } from '../lib/dates';
import { duration, won } from '../lib/format';
import { gradesFor, SCHOOL_LABEL } from '../lib/school';
import {
  computeStudentMonth,
  FIRST_MONTH,
  lessonsOn,
  rateDiffersBetween,
  rateFor,
  rateHistoryFrom,
  refreshIssuedSnapshots,
  scheduleOnlyMonth,
  weeklyMinutes,
} from '../lib/tuition';
import { putLegacySchedule } from '../utils/storage';
import { AmountInput, Button, Chip, cx, DurationPicker, Field, inputClass, Segmented, Sheet } from './kit';

const SUBJECTS = ['영어', '수학', '국어', '과학'];

interface Draft {
  displayName: string;
  subject: string;
  schoolType: SchoolType;
  schoolName: string;
  grade: string;
  className: string;
  phoneNumber: string;
  parentName: string;
  lessons: WeeklyLessons;
  customRate: boolean;
  rate: number | null;
  scheduleScope: 'all' | 'from' | 'month';
  scheduleFrom: string;
  startDate: string;
  memo: string;
}

function sameLessons(a: WeeklyLessons, b: WeeklyLessons): boolean {
  return DAY_KEYS.every(
    (d) => (a[d]?.minutes || 0) === (b[d]?.minutes || 0) && (a[d]?.start || '') === (b[d]?.start || ''),
  );
}

function tenMinuteLessons(lessons: WeeklyLessons): WeeklyLessons {
  const next: WeeklyLessons = {};
  for (const day of DAY_KEYS) {
    const lesson = lessons[day];
    if (lesson) next[day] = { ...lesson, minutes: Math.max(10, Math.floor(lesson.minutes / 10) * 10) };
  }
  return next;
}

export function StudentSheet({
  open,
  onOpenChange,
  student,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  student?: Student;
}) {
  const { students, settings, calc, addStudent, mutate, deleteStudent } = useStore();
  const [d, setD] = useState<Draft | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [durationDay, setDurationDay] = useState<DayKey | null>(null);
  const [endDate, setEndDate] = useState(todayKey());
  const [saving, setSaving] = useState(false);
  const thisMonth = toMonthKey(new Date());

  useEffect(() => {
    if (!open) return;
    setEndOpen(false);
    setDurationDay(null);
    setEndDate(todayKey());
    if (student) {
      const type = student.schoolType || 'korean';
      const rate = rateFor(student, thisMonth) || settings.defaultRates[type];
      setD({
        displayName: student.displayName,
        subject: student.subject || '',
        schoolType: type,
        schoolName: student.schoolName || '',
        grade: student.grade || '',
        className: student.className || '',
        phoneNumber: student.phoneNumber || '',
        parentName: student.parentName || '',
        lessons: tenMinuteLessons(lessonsOn(student, todayKey())),
        customRate: Boolean(student.customRate) || rate !== settings.defaultRates[type],
        rate,
        scheduleScope: 'all',
        scheduleFrom: FIRST_MONTH,
        startDate: student.startDate || '',
        memo: student.memo || '',
      });
    } else {
      setD({
        displayName: '',
        subject: '영어',
        schoolType: 'korean',
        schoolName: '',
        grade: '',
        className: '',
        phoneNumber: '',
        parentName: '',
        lessons: {},
        customRate: false,
        rate: settings.defaultRates.korean,
        scheduleScope: 'all',
        scheduleFrom: thisMonth,
        startDate: todayKey(),
        memo: '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student?.id]);

  const schoolNames = useMemo(
    () => Array.from(new Set(students.map((s) => s.schoolName).filter(Boolean) as string[])).sort(),
    [students],
  );
  const classNames = useMemo(
    () => Array.from(new Set(students.map((s) => s.className).filter(Boolean) as string[])).sort(),
    [students],
  );

  if (!d) return null;

  const set = (patch: Partial<Draft>) => setD((prev) => (prev ? { ...prev, ...patch } : prev));
  const rate = d.customRate ? d.rate || 0 : settings.defaultRates[d.schoolType];
  const originalLessons = student ? lessonsOn(student, todayKey()) : {};
  const lessonsChanged = Boolean(student) && !sameLessons(originalLessons, d.lessons);
  const hasDatedSchedule = Boolean(student?.schedules?.some((v) => v.from > '0000-01-01'));
  const scheduleChanged = lessonsChanged || hasDatedSchedule;
  const originalRate = student ? rateFor(student, thisMonth) : 0;
  // 이번 달 단가가 같아도 이전 달에 예전 단가가 남아 있으면 함께 맞춤
  const staleBefore = Boolean(student) && rate === originalRate && rateDiffersBetween(student!, FIRST_MONTH, thisMonth, rate);
  const rateChanged = Boolean(student) && (rate !== originalRate || staleBefore);
  const scheduleMonthOptions = Array.from({ length: 25 }, (_, i) => shiftMonth(thisMonth, i - 12));
  const weekly = weeklyMinutes(d.lessons);
  const dayCount = DAY_KEYS.filter((k) => d.lessons[k]).length;

  const toggleDay = (k: DayKey) => {
    const next = { ...d.lessons };
    if (next[k]) delete next[k];
    else {
      const last = DAY_KEYS.map((x) => d.lessons[x]).filter(Boolean).pop();
      next[k] = { minutes: last?.minutes || 90, start: last?.start };
    }
    set({ lessons: next });
  };
  const setDay = (k: DayKey, patch: Partial<{ minutes: number; start?: string }>) => {
    const cur = d.lessons[k];
    if (!cur) return;
    set({ lessons: { ...d.lessons, [k]: { ...cur, ...patch } } });
  };

  const buildPatch = (): Partial<Student> | null => {
    const name = d.displayName.trim();
    if (!name) {
      toast.error('이름을 입력해주세요');
      return null;
    }
    if (!d.subject.trim()) {
      toast.error('과목을 입력해주세요');
      return null;
    }
    if (rate <= 0) {
      toast.error('시간당 단가를 입력해주세요');
      return null;
    }
    const lessons: WeeklyLessons = {};
    DAY_KEYS.forEach((k) => {
      const l = d.lessons[k];
      if (l && l.minutes > 0) lessons[k] = l.start ? { minutes: l.minutes, start: l.start } : { minutes: l.minutes };
    });
    const patch: Partial<Student> = {
      displayName: name,
      subject: d.subject.trim(),
      schoolType: d.schoolType,
      schoolName: d.schoolName.trim() || undefined,
      grade: d.grade || undefined,
      className: d.className.trim() || undefined,
      phoneNumber: d.phoneNumber.trim(),
      parentName: d.parentName.trim() || undefined,
      memo: d.memo.trim() || undefined,
      startDate: d.startDate || undefined,
      customRate: d.customRate && rate !== settings.defaultRates[d.schoolType],
      hourlyRate: rate,
      lessons,
      pricePerClass: 0,
    };
    if (student) {
      if (rateChanged) {
        patch.rateHistory = rateHistoryFrom(student, FIRST_MONTH, rate);
        patch.hourlyRate = rateFor({ ...student, rateHistory: patch.rateHistory }, thisMonth);
      }
      if (scheduleChanged) {
        const from = `${d.scheduleFrom}-01`;
        if (d.scheduleScope === 'all') {
          patch.schedules = [{ from: '0000-01-01', lessons }];
        } else if (d.scheduleScope === 'month') {
          patch.schedules = scheduleOnlyMonth(student, d.scheduleFrom, lessons);
        } else {
          const versions = student.schedules?.length
            ? [...student.schedules]
            : [{ from: '0000-01-01', lessons: originalLessons }];
          patch.schedules = [...versions.filter((v) => v.from < from), { from, lessons }];
        }
      } else {
        delete patch.lessons;
      }
    }
    return patch;
  };

  const save = async () => {
    const patch = buildPatch();
    if (!patch) return;
    setSaving(true);
    try {
      if (student) {
        const ok = await mutate(student.id, () => {
          if (!rateChanged && !scheduleChanged) return patch;
          const refreshed = refreshIssuedSnapshots({ ...student, ...patch }, calc);
          return { ...patch, months: refreshed.months };
        });
        if (ok) toast.success(`${patch.displayName} 정보를 선택한 범위에 적용했습니다`);
        if (ok && patch.lessons) syncLegacy(student.id, patch.lessons);
        if (ok) onOpenChange(false);
      } else {
        const created = await addStudent({ ...(patch as Student), displayName: patch.displayName! });
        syncLegacy(created.id, patch.lessons || {});
        toast.success(`${created.displayName} 학생을 등록했습니다`);
        onOpenChange(false);
      }
    } catch {
      toast.error('저장하지 못했습니다. 인터넷 연결을 확인해주세요.');
    } finally {
      setSaving(false);
    }
  };

  const syncLegacy = (id: string, lessons: WeeklyLessons) => {
    const days = Object.fromEntries(DAY_KEYS.map((k) => [k, Boolean(lessons[k])])) as Record<DayKey, boolean>;
    putLegacySchedule(id, days).catch(() => undefined);
  };

  const endLessons = async () => {
    if (!student) return;
    const ok = await mutate(student.id, () => ({ endDate }));
    if (ok) {
      toast.success(`${student.displayName} 수업 종료 (${dotDate(endDate)}) · 기록은 보관됩니다`);
      onOpenChange(false);
    }
  };

  const restart = async () => {
    if (!student) return;
    const ok = await mutate(student.id, () => ({ endDate: undefined as unknown as string }));
    if (ok) toast.success(`${student.displayName} 수업을 다시 시작합니다`);
  };

  const remove = async () => {
    if (!student) return;
    if (
      !window.confirm(
        `${student.displayName}(${student.subject}) 학생을 완전히 삭제할까요?\n\n결석·보충·정산 기록까지 모두 지워지고 되돌릴 수 없습니다.\n그만둔 학생은 "수업 종료"를 쓰면 기록이 보관됩니다.`,
      )
    )
      return;
    try {
      await deleteStudent(student.id);
      toast.success('삭제했습니다');
      onOpenChange(false);
    } catch {
      toast.error('삭제하지 못했습니다');
    }
  };

  // 미리보기: 이번 달 예상 수업료
  const preview = computeStudentMonth(
    {
      ...(student || ({ id: 'new', name: '', displayName: '', phoneNumber: '', subject: '', createdAt: '', pricePerClass: 0 } as Student)),
      lessons: d.lessons,
      schedules: undefined,
      hourlyRate: rate,
      rateHistory: undefined,
      startDate: d.startDate || undefined,
      endDate: undefined,
      events: [],
      months: {},
    },
    thisMonth,
    calc,
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={student ? '학생 정보 수정' : '새 학생 등록'}
      description={student ? `${student.displayName} · ${student.subject}` : '필수: 이름 · 과목 · 학교 · 요일별 수업 시간'}
      wide
      footer={
        <Button variant="dark" size="lg" className="w-full" onClick={save} disabled={saving}>
          {saving ? '저장 중…' : student ? '저장' : '등록'}
        </Button>
      }
    >
      <div className="space-y-6">
        {student?.endDate && (
          <div className="flex items-center gap-3 rounded-2xl bg-stone-100 px-4 py-3 text-sm">
            <UserMinus className="h-4 w-4 text-stone-500" />
            <div className="flex-1">
              <b>{dotDate(student.endDate)}</b>에 수업 종료된 학생입니다
            </div>
            <button onClick={restart} className="font-bold underline">
              다시 시작
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="이름">
            <input className={inputClass} value={d.displayName} onChange={(e) => set({ displayName: e.target.value })} placeholder="김민준" autoComplete="off" />
          </Field>
          <Field label="과목">
            <input className={inputClass} value={d.subject} onChange={(e) => set({ subject: e.target.value })} list="subject-list" />
            <datalist id="subject-list">
              {SUBJECTS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
        </div>
        <div className="-mt-3 flex flex-wrap gap-1.5">
          {SUBJECTS.map((s) => (
            <Chip key={s} active={d.subject === s} onClick={() => set({ subject: s })} className="py-1.5">
              {s}
            </Chip>
          ))}
        </div>

        <Field label="학교">
          <Segmented
            full
            value={d.schoolType}
            onChange={(v) => {
              const keepGrade = gradesFor(v).includes(d.grade);
              set({ schoolType: v, grade: keepGrade ? d.grade : '', rate: d.customRate ? d.rate : settings.defaultRates[v] });
            }}
            options={[
              { value: 'korean', label: `한국학교 · ${won(settings.defaultRates.korean)}/h` },
              { value: 'international', label: `국제학교 · ${won(settings.defaultRates.international)}/h` },
            ]}
          />
        </Field>

        <Field label="학년">
          <div className="grid grid-cols-6 gap-1.5">
            {gradesFor(d.schoolType).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => set({ grade: d.grade === g ? '' : g })}
                className={cx(
                  'h-10 rounded-xl border text-[13px] font-bold',
                  d.grade === g ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 text-stone-600',
                )}
              >
                {g}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="학교 이름" hint="선택">
            <input className={inputClass} value={d.schoolName} onChange={(e) => set({ schoolName: e.target.value })} list="school-list" placeholder={d.schoolType === 'international' ? '예: 화성' : '예: 대치중'} />
            <datalist id="school-list">
              {schoolNames.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="반" hint="선택">
            <input className={inputClass} value={d.className} onChange={(e) => set({ className: e.target.value })} list="class-list" placeholder="예: 중3남" />
            <datalist id="class-list">
              {classNames.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
        </div>

        {/* 요일별 수업 시간 */}
        <Field label="요일별 수업 시간" hint={weekly > 0 ? `주 ${dayCount}회 · ${duration(weekly)}` : '요일을 눌러 추가'}>
          <div className="grid grid-cols-7 gap-1.5">
            {DAY_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => toggleDay(k)}
                className={cx(
                  'h-11 rounded-xl border text-sm font-extrabold',
                  d.lessons[k] ? 'border-[#F5C518] bg-[#F5C518] text-stone-900' : 'border-stone-200 text-stone-400',
                  (k === 'saturday' || k === 'sunday') && !d.lessons[k] && 'text-rose-300',
                )}
              >
                {DAY_LABEL[k]}
              </button>
            ))}
          </div>
          <div className="space-y-2 pt-1">
            {DAY_KEYS.filter((k) => d.lessons[k]).map((k) => {
              const l = d.lessons[k]!;
              return (
                <div key={k} className="space-y-2">
                  <div className="flex items-center gap-2 rounded-2xl bg-stone-50 px-3 py-2">
                    <div className="w-6 text-center text-sm font-extrabold">{DAY_LABEL[k]}</div>
                    <input
                      type="time"
                      value={l.start || ''}
                      onChange={(e) => setDay(k, { start: e.target.value || undefined })}
                      className="h-10 w-[104px] rounded-xl border border-stone-200 bg-white px-2 text-sm tabular-nums"
                      aria-label={`${DAY_LABEL[k]}요일 시작 시각`}
                    />
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDay(k, { minutes: Math.max(10, Math.ceil(l.minutes / 10) * 10 - 10) })}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white"
                        aria-label="10분 줄이기"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDurationDay(durationDay === k ? null : k)}
                        className="w-[84px] text-center text-sm font-extrabold tabular-nums underline decoration-stone-300 underline-offset-4"
                        aria-label={`${DAY_LABEL[k]}요일 수업 시간 선택`}
                      >
                        {duration(l.minutes)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDay(k, { minutes: Math.floor(l.minutes / 10) * 10 + 10 })}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white"
                        aria-label="10분 늘리기"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {durationDay === k && (
                    <div className="rounded-2xl border border-stone-200 bg-white p-3">
                      <DurationPicker value={l.minutes} onChange={(minutes) => setDay(k, { minutes })} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {scheduleChanged && (
            <div className="mt-2 space-y-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-[13px] font-semibold text-amber-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">바뀐 시간표 적용 범위</span>
                <select
                  value={d.scheduleScope}
                  onChange={(e) => {
                    const scheduleScope = e.target.value as Draft['scheduleScope'];
                    set({ scheduleScope, scheduleFrom: scheduleScope === 'all' ? FIRST_MONTH : d.scheduleFrom === FIRST_MONTH ? thisMonth : d.scheduleFrom });
                  }}
                  className="h-9 rounded-lg border border-amber-200 bg-white px-2 text-sm"
                >
                  <option value="all">이전 달 포함 모든 달</option>
                  <option value="from">선택한 달부터</option>
                  <option value="month">선택한 한 달만</option>
                </select>
                {d.scheduleScope !== 'all' && (
                  <select
                    value={d.scheduleFrom}
                    onChange={(e) => set({ scheduleFrom: e.target.value })}
                    className="h-9 rounded-lg border border-amber-200 bg-white px-2 text-sm"
                  >
                    {scheduleMonthOptions.map((m) => (
                      <option key={m} value={m}>
                        {monthLabel(m)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {d.scheduleScope === 'from' && (
                <p className="text-xs text-amber-800">
                  {monthLabel(d.scheduleFrom)} 이전은 기존 시간표를 유지하고, {monthLabel(d.scheduleFrom)}부터 바뀐 시간표를 적용합니다.
                </p>
              )}
              {d.scheduleScope === 'month' && (
                <p className="text-xs text-amber-800">
                  {monthLabel(d.scheduleFrom)}만 바뀐 시간표를 적용하고, 이전 달과 다음 달부터는 기존 시간표를 유지합니다.
                </p>
              )}
              {d.scheduleScope === 'all' && (hasDatedSchedule && !lessonsChanged
                ? '날짜별로 나뉘어 저장된 기존 시간표도 현재 시간으로 통일합니다. 저장만 누르면 됩니다.'
                : '바뀐 시간표를 이전 달을 포함한 모든 수업에 적용합니다.')}
            </div>
          )}
        </Field>

        {/* 단가 */}
        <Field label="시간당 단가">
          <div className="flex items-center justify-between rounded-2xl bg-stone-50 px-4 py-3">
            <div>
              <div className="text-base font-extrabold tabular-nums">{won(rate)} / 시간</div>
              <div className="text-xs text-stone-500">
                {d.customRate ? '이 학생만 다른 단가 (예외)' : `${SCHOOL_LABEL[d.schoolType]} 기본 단가`}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-bold text-stone-600">
              예외 단가
              <input
                type="checkbox"
                checked={d.customRate}
                onChange={(e) => set({ customRate: e.target.checked, rate: e.target.checked ? rate : settings.defaultRates[d.schoolType] })}
                className="h-5 w-5 accent-stone-900"
              />
            </label>
          </div>
          {d.customRate && <AmountInput value={d.rate} onChange={(v) => set({ rate: v })} placeholder="시간당 금액" />}
          {rateChanged && (
            <div className="rounded-2xl bg-amber-50 px-3 py-2.5 text-[13px] font-semibold text-amber-900">
              {staleBefore
                ? `이전 달에 남아 있는 예전 단가도 ${won(rate)}으로 맞춥니다`
                : `${won(originalRate)} → ${won(rate)} · 이전 달을 포함한 모든 달에 적용`}
            </div>
          )}
        </Field>

        {/* 미리보기 */}
        <div className="rounded-2xl border border-stone-200 p-4">
          <div className="text-xs font-bold text-stone-500">{monthLabel(thisMonth)} 예상 (결석·보충 반영 전)</div>
          <div className="mt-1 flex items-baseline justify-between">
            <div className="text-sm text-stone-600">
              정규 {preview.sessions.length}회 · {duration(preview.scheduledMinutes)}
            </div>
            <div className="text-xl font-extrabold tabular-nums">{won(preview.tuition)}</div>
          </div>
          {DAY_KEYS.filter((k) => d.lessons[k]).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">
              {DAY_KEYS.filter((k) => d.lessons[k]).map((k) => (
                <span key={k} className="tabular-nums">
                  {DAY_LABEL[k]} 회당 {won(Math.round((rate * d.lessons[k]!.minutes) / 60))}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="학부모 연락처" hint="선택">
            <input className={inputClass} type="tel" inputMode="tel" value={d.phoneNumber} onChange={(e) => set({ phoneNumber: e.target.value })} placeholder="010-0000-0000" />
          </Field>
          <Field label="수업 시작일" hint={student ? '선택' : '이날부터 계산'}>
            <input className={inputClass} type="date" value={d.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
        </div>
        <Field label="메모" hint="선택 · 명세서에는 표시되지 않음">
          <input className={inputClass} value={d.memo} onChange={(e) => set({ memo: e.target.value })} />
        </Field>

        {student && (
          <div className="space-y-2 border-t border-stone-100 pt-5">
            {!student.endDate &&
              (endOpen ? (
                <div className="space-y-3 rounded-2xl border border-stone-200 p-4">
                  <div className="text-sm font-bold">마지막 수업 날짜</div>
                  <input type="date" className={inputClass} value={endDate} onChange={(e) => e.target.value && setEndDate(e.target.value)} />
                  <p className="text-xs text-stone-500">이 날짜 이후 수업은 계산되지 않고, 학생 목록의 "종료" 탭으로 옮겨집니다. 지난 결석·보충·정산 기록은 그대로 보관됩니다.</p>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setEndOpen(false)}>
                      취소
                    </Button>
                    <Button variant="dark" className="flex-1" onClick={endLessons}>
                      수업 종료
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" className="w-full" onClick={() => setEndOpen(true)}>
                  <UserMinus className="h-4 w-4" /> 수업 종료 (그만둔 학생)
                </Button>
              ))}
            {student.endDate && (
              <Button variant="outline" className="w-full" onClick={restart}>
                <UserPlus className="h-4 w-4" /> 수업 다시 시작
              </Button>
            )}
            <Button variant="danger" className="w-full" onClick={remove}>
              <Trash2 className="h-4 w-4" /> 완전 삭제
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
