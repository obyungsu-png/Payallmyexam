import { useEffect, useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { LessonEvent, LessonEventType, Student } from '../types';
import { useStore } from '../data/store';
import { monthKeyOf, shiftDate, shiftMonth, shortDate, todayKey, monthLabel } from '../lib/dates';
import { duration, num, uid, won } from '../lib/format';
import { compareStudents, deductionOn, scheduledDatesInMonth, typicalMinutes } from '../lib/day';
import { rateFor, scheduledMinutesOn } from '../lib/tuition';
import { needsMigration } from '../lib/migration';
import { studentTagline } from '../lib/school';
import { AmountInput, Button, Chip, cx, DurationPicker, Field, inputClass, SchoolBadge, Segmented, Sheet } from './kit';

export const EVENT_LABEL: Record<LessonEventType, string> = {
  absent: '결석',
  cancel: '휴강',
  makeup: '보충',
};

const MEMO_SUGGEST: Record<LessonEventType, string[]> = {
  absent: ['병결', '개인 사정', '학교 행사', '여행', '지각', '조퇴'],
  cancel: ['공휴일', '명절', '학원 사정', '선생님 사정'],
  makeup: ['결석 보충', '시험 대비', '추가 수업', '휴강 보충'],
};

export interface EventSheetProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  studentId?: string;
  date?: string;
  type?: LessonEventType;
  /** 기존 기록 수정 */
  edit?: { studentId: string; event: LessonEvent };
}

export function EventSheet({ open, onOpenChange, studentId, date, type, edit }: EventSheetProps) {
  const { students, addEvent, updateEvent, removeEvent } = useStore();
  const [sid, setSid] = useState<string | undefined>();
  const [kind, setKind] = useState<LessonEventType>('makeup');
  const [day, setDay] = useState(todayKey());
  const [pickMonth, setPickMonth] = useState(monthKeyOf(todayKey()));
  const [full, setFull] = useState(true);
  const [minutes, setMinutes] = useState(60);
  const [memo, setMemo] = useState('');
  const [query, setQuery] = useState('');
  // 보충만: 평소와 다른 시간당 단가
  const [ownRate, setOwnRate] = useState(false);
  const [makeupRate, setMakeupRate] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    if (edit) {
      setSid(edit.studentId);
      setKind(edit.event.type);
      setDay(edit.event.date);
      setPickMonth(monthKeyOf(edit.event.date));
      setFull(Boolean(edit.event.full));
      setMinutes(edit.event.minutes || 60);
      setMemo(edit.event.memo || '');
      setOwnRate(typeof edit.event.rate === 'number');
      setMakeupRate(edit.event.rate ?? null);
    } else {
      const d = date || todayKey();
      const s = students.find((x) => x.id === studentId);
      setSid(studentId);
      setKind(type || 'makeup');
      setDay(d);
      setPickMonth(monthKeyOf(d));
      setFull(true);
      setMinutes(type === 'makeup' || !type ? typicalMinutes(s) : scheduledMinutesOn(s || ({} as Student), d) || 60);
      setMemo('');
      setOwnRate(false);
      setMakeupRate(null);
    }
    setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const student = students.find((s) => s.id === sid);
  const isDeduction = kind !== 'makeup';
  const scheduledOnDay = student ? scheduledMinutesOn(student, day) : 0;
  const normalRate = student ? rateFor(student, monthKeyOf(day)) : 0;
  const useOwnRate = kind === 'makeup' && ownRate && (makeupRate || 0) > 0 && makeupRate !== normalRate;

  const candidates = useMemo(() => {
    const q = query.trim();
    return students
      .filter((s) => !needsMigration(s))
      .filter((s) => !s.endDate || s.endDate >= shiftDate(todayKey(), -62))
      .filter((s) => !q || s.displayName.includes(q) || (s.grade || '').includes(q) || (s.schoolName || '').includes(q))
      .sort(compareStudents);
  }, [students, query]);

  const scheduleChips = useMemo(
    () => (student ? scheduledDatesInMonth(student, pickMonth) : []),
    [student, pickMonth],
  );

  // 결석·휴강은 정규 수업일만 선택 가능
  useEffect(() => {
    if (!open || !student || !isDeduction || edit) return;
    if (scheduledOnDay > 0) return;
    const inMonth = scheduledDatesInMonth(student, monthKeyOf(day));
    const next = inMonth.find((x) => x.date >= day) || inMonth[inMonth.length - 1];
    if (next) setDay(next.date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sid, kind]);

  useEffect(() => {
    if (kind === 'makeup' && student && !edit) setMinutes(typicalMinutes(student));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, kind]);

  const save = async () => {
    if (!student) return toast.error('학생을 선택해주세요');
    if (isDeduction && scheduledOnDay <= 0) return toast.error(`${shortDate(day)}에는 정규 수업이 없습니다`);
    if (kind === 'makeup' && ownRate && !(makeupRate && makeupRate > 0)) return toast.error('보충 단가를 입력해주세요');
    const event: LessonEvent = {
      id: edit?.event.id || uid(),
      date: day,
      type: kind,
      full: isDeduction ? full : undefined,
      minutes: isDeduction && full ? scheduledOnDay : Math.min(minutes, isDeduction ? scheduledOnDay : minutes),
      memo: memo.trim() || undefined,
      createdAt: edit?.event.createdAt || new Date().toISOString(),
    };
    if (useOwnRate) event.rate = makeupRate!;
    onOpenChange(false);
    const ok = edit ? await updateEvent(student.id, event) : await addEvent(student.id, event);
    if (ok) {
      toast.success(
        `${student.displayName} ${shortDate(day)} ${EVENT_LABEL[kind]} ${isDeduction && full ? '' : duration(event.minutes)} ${edit ? '수정' : '기록'}됨`,
        edit
          ? undefined
          : { action: { label: '되돌리기', onClick: () => removeEvent(student.id, event.id) } },
      );
    }
  };

  const remove = async () => {
    if (!edit) return;
    onOpenChange(false);
    const s = students.find((x) => x.id === edit.studentId);
    const ok = await removeEvent(edit.studentId, edit.event.id);
    if (ok && s) {
      toast.success(`${s.displayName} ${shortDate(edit.event.date)} ${EVENT_LABEL[edit.event.type]} 삭제됨`, {
        action: { label: '되돌리기', onClick: () => addEvent(edit.studentId, edit.event) },
      });
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={edit ? '기록 수정' : '결석 · 보충 기록'}
      description={student ? `${student.displayName} · ${student.subject}` : '학생을 선택하세요'}
      footer={
        <div className="flex gap-2">
          {edit && (
            <Button variant="danger" onClick={remove} className="w-14" size="lg">
              <Trash2 className="h-5 w-5" />
            </Button>
          )}
          <Button variant="dark" size="lg" className="flex-1" onClick={save} disabled={!student}>
            {edit ? '수정 저장' : `${EVENT_LABEL[kind]} 기록하기`}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Segmented
          full
          value={kind}
          onChange={(v) => setKind(v)}
          options={[
            { value: 'makeup', label: '보충 +' },
            { value: 'absent', label: '결석 −' },
            { value: 'cancel', label: '휴강 −' },
          ]}
        />

        {/* 학생 */}
        {!student ? (
          <Field label="학생">
            <div className="relative">
              <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                className={cx(inputClass, 'pl-10')}
                placeholder="이름 또는 학년 검색"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="mt-2 max-h-[38dvh] space-y-1 overflow-y-auto">
              {candidates.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSid(s.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-3 text-left active:bg-stone-100 hover:bg-stone-50"
                >
                  <SchoolBadge type={s.schoolType} />
                  <span className="font-bold text-stone-900">{s.displayName}</span>
                  <span className="text-sm text-stone-500">{s.subject}</span>
                  <span className="ml-auto text-xs text-stone-400">{studentTagline(s)}</span>
                </button>
              ))}
              {candidates.length === 0 && <div className="py-6 text-center text-sm text-stone-400">검색 결과가 없습니다</div>}
            </div>
          </Field>
        ) : (
          <div className="flex items-center gap-2.5 rounded-2xl bg-stone-50 px-4 py-3">
            <SchoolBadge type={student.schoolType} />
            <span className="font-bold">{student.displayName}</span>
            <span className="text-sm text-stone-500">
              {student.subject} · {studentTagline(student)}
            </span>
            {!edit && (
              <button className="ml-auto text-sm font-bold text-stone-500 underline" onClick={() => setSid(undefined)}>
                변경
              </button>
            )}
          </div>
        )}

        {student && (
          <>
            {/* 날짜 */}
            {isDeduction ? (
              <Field
                label="수업 날짜"
                hint={
                  <span className="inline-flex items-center gap-1">
                    <button className="px-1 font-bold" onClick={() => setPickMonth(shiftMonth(pickMonth, -1))}>
                      ‹
                    </button>
                    {monthLabel(pickMonth)}
                    <button className="px-1 font-bold" onClick={() => setPickMonth(shiftMonth(pickMonth, 1))}>
                      ›
                    </button>
                  </span>
                }
              >
                <div className="flex flex-wrap gap-1.5">
                  {scheduleChips.map((x) => {
                    const st = deductionOn(student, x.date, x.minutes);
                    const taken = st.deducted > 0 && !(edit && edit.event.date === x.date);
                    return (
                      <button
                        key={x.date}
                        onClick={() => setDay(x.date)}
                        className={cx(
                          'rounded-xl border px-2.5 py-2 text-[13px] font-bold tabular-nums',
                          day === x.date
                            ? kind === 'cancel'
                              ? 'border-amber-500 bg-amber-500 text-white'
                              : 'border-rose-500 bg-rose-500 text-white'
                            : taken
                              ? 'border-rose-200 bg-rose-50 text-rose-400 line-through'
                              : 'border-stone-200 text-stone-700',
                          x.date === todayKey() && day !== x.date && 'ring-2 ring-[#F5C518]',
                        )}
                      >
                        {shortDate(x.date)}
                      </button>
                    );
                  })}
                  {scheduleChips.length === 0 && <div className="text-sm text-stone-400">이 달에는 정규 수업이 없습니다</div>}
                </div>
              </Field>
            ) : (
              <Field label="보충 날짜">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip active={day === todayKey()} onClick={() => setDay(todayKey())}>
                    오늘
                  </Chip>
                  <Chip active={day === shiftDate(todayKey(), -1)} onClick={() => setDay(shiftDate(todayKey(), -1))}>
                    어제
                  </Chip>
                  <input
                    type="date"
                    value={day}
                    onChange={(e) => e.target.value && setDay(e.target.value)}
                    className="h-10 rounded-full border border-stone-200 px-3 text-sm font-semibold"
                  />
                </div>
                <div className="text-xs text-stone-500">{shortDate(day)}에 보충한 수업은 {monthLabel(monthKeyOf(day))} 수업료에 더해집니다</div>
              </Field>
            )}

            {/* 시간 */}
            {isDeduction ? (
              <Field label="차감 시간" hint={scheduledOnDay > 0 ? `이날 수업 ${duration(scheduledOnDay)}` : undefined}>
                <Segmented
                  full
                  value={full ? 'full' : 'part'}
                  onChange={(v) => {
                    setFull(v === 'full');
                    if (v === 'part') setMinutes(Math.min(30, scheduledOnDay || 30));
                  }}
                  options={[
                    { value: 'full', label: `전체 (${duration(scheduledOnDay || 0)})` },
                    { value: 'part', label: '일부 (지각·조퇴)' },
                  ]}
                />
                {!full && (
                  <div className="mt-3">
                    <DurationPicker value={minutes} onChange={setMinutes} presets={[10, 20, 30, 40, 60]} max={scheduledOnDay || undefined} />
                  </div>
                )}
              </Field>
            ) : (
              <>
                <Field label="보충 시간">
                  <DurationPicker value={minutes} onChange={setMinutes} />
                </Field>
                <Field label="보충 단가" hint="이 보충만 다르게 받을 때">
                  <Segmented
                    full
                    value={ownRate ? 'own' : 'normal'}
                    onChange={(v) => {
                      setOwnRate(v === 'own');
                      if (v === 'own' && !makeupRate) setMakeupRate(normalRate || null);
                    }}
                    options={[
                      { value: 'normal', label: `평소 단가 (시간당 ${num(normalRate)}원)` },
                      { value: 'own', label: '다른 단가' },
                    ]}
                  />
                  {ownRate && (
                    <div className="mt-3 space-y-1.5">
                      <AmountInput value={makeupRate} onChange={setMakeupRate} placeholder="보충 시간당 금액" />
                      <div className="text-xs text-stone-500">
                        {duration(minutes)} × {num(makeupRate || 0)}원 ={' '}
                        <b className="text-stone-800">{won(((makeupRate || 0) * minutes) / 60)}</b>
                        {makeupRate === normalRate && ' (평소 단가와 같아요)'}
                      </div>
                    </div>
                  )}
                </Field>
              </>
            )}

            {/* 메모 */}
            <Field label="메모" hint="명세서에 함께 표시됩니다">
              <input className={inputClass} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택 입력" />
              <div className="flex flex-wrap gap-1.5">
                {MEMO_SUGGEST[kind].map((m) => (
                  <button
                    key={m}
                    onClick={() => setMemo(m)}
                    className={cx(
                      'rounded-lg px-2.5 py-1 text-[13px] font-semibold',
                      memo === m ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600',
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </Field>
          </>
        )}
      </div>
    </Sheet>
  );
}
