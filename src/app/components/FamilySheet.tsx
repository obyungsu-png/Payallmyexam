import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Copy, FileText, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import type { Adjustment, LessonEvent } from '../types';
import { useStore } from '../data/store';
import { dotDate, monthKeyOf, shiftMonth, shortDate, toDateKey, todayKey } from '../lib/dates';
import { duration, durationShort, num, signedWon, uid, won } from '../lib/format';
import { computeStudentMonth, displayPriceLines, hasOwnRate, snapshotOf, type FamilyMonth, type StudentMonth } from '../lib/tuition';
import { buildStatement, familyTagline, monthName, statementText, asOfDate } from '../lib/statement';
import { AmountInput, Button, cx, Field, inputClass, Segmented, Sheet } from './kit';
import { EventSheet, type EventSheetProps } from './EventSheet';

export function receiptPath(monthKey: string, studentId: string) {
  return `/receipt/${monthKey}/${encodeURIComponent(studentId)}`;
}

export function FamilySheet({
  family,
  monthKey,
  open,
  onOpenChange,
}: {
  family: FamilyMonth | null;
  monthKey: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { students, settings, calc, mutateMany, addEvent, removeEvent, updateMonth } = useStore();
  const navigate = useNavigate();
  const [eventSheet, setEventSheet] = useState<Omit<EventSheetProps, 'open' | 'onOpenChange'> | null>(null);
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjLabel, setAdjLabel] = useState('교재비');
  const [adjSign, setAdjSign] = useState<'plus' | 'minus'>('plus');
  const [adjAmount, setAdjAmount] = useState<number | null>(null);
  const [payDate, setPayDate] = useState(todayKey());
  const [payMethod, setPayMethod] = useState<'transfer' | 'card' | 'cash'>('transfer');

  if (!family) return null;
  const ids = family.members.map((m) => m.student.id);
  const primaryId = family.primary.id;

  const toggleSession = async (m: StudentMonth, date: string) => {
    const s = m.sessions.find((x) => x.date === date);
    if (!s) return;
    if (s.status === 'held') {
      const event: LessonEvent = {
        id: uid(),
        date,
        type: 'absent',
        full: true,
        minutes: s.scheduledMinutes,
        createdAt: new Date().toISOString(),
      };
      const ok = await addEvent(m.student.id, event);
      if (ok)
        toast.success(`${shortDate(date)} 결석 −${duration(s.scheduledMinutes)}`, {
          action: { label: '되돌리기', onClick: () => removeEvent(m.student.id, event.id) },
        });
    } else if (s.events.length === 1) {
      setEventSheet({ edit: { studentId: m.student.id, event: s.events[0] } });
    } else {
      const removed = s.events;
      const ok = await mutateMany([m.student.id], (st) => ({
        events: (st.events || []).filter((e) => !removed.some((r) => r.id === e.id)),
      }));
      if (ok) toast.success(`${shortDate(date)} 출석으로 변경`);
    }
  };

  const issue = async () => {
    const now = new Date().toISOString();
    const ok = await mutateMany(ids, (s) => {
      const live = computeStudentMonth(s, monthKey, calc);
      const rec = s.months?.[monthKey] || {};
      return { months: { ...(s.months || {}), [monthKey]: { ...rec, issued: snapshotOf(live, now) } } };
    });
    if (ok) toast.success(`${family.name} ${monthName(monthKey)} 수업료 발송 완료로 표시했습니다`);
  };

  const unissue = async () => {
    if (!window.confirm('발송 표시를 취소할까요? 금액이 다시 실시간 계산으로 바뀝니다.')) return;
    await mutateMany(ids, (s) => {
      const rec = { ...(s.months?.[monthKey] || {}) };
      delete rec.issued;
      return { months: { ...(s.months || {}), [monthKey]: rec } };
    });
  };

  const pay = async () => {
    const ok = await mutateMany(ids, (s) => {
      const live = computeStudentMonth(s, monthKey, calc);
      const rec = s.months?.[monthKey] || {};
      return {
        months: {
          ...(s.months || {}),
          [monthKey]: { ...rec, paidAt: payDate, payMethod, paidAmount: live.due },
        },
      };
    });
    if (ok) toast.success(`${family.name} 입금 확인 (${won(family.due)})`);
  };

  const unpay = async () => {
    await mutateMany(ids, (s) => {
      const rec = { ...(s.months?.[monthKey] || {}) };
      delete rec.paidAt;
      delete rec.paidAmount;
      delete rec.payMethod;
      return { months: { ...(s.months || {}), [monthKey]: rec } };
    });
  };

  const addAdjustment = async () => {
    if (!adjAmount || !adjLabel.trim()) return toast.error('항목과 금액을 입력해주세요');
    const adj: Adjustment = { id: uid(), label: adjLabel.trim(), amount: adjSign === 'minus' ? -Math.abs(adjAmount) : Math.abs(adjAmount) };
    const ok = await updateMonth(primaryId, monthKey, (rec) => ({ ...rec, adjustments: [...(rec.adjustments || []), adj] }));
    if (ok) {
      setAdjOpen(false);
      setAdjAmount(null);
    }
  };

  const removeAdjustment = (studentId: string, id: string) =>
    updateMonth(studentId, monthKey, (rec) => ({ ...rec, adjustments: (rec.adjustments || []).filter((a) => a.id !== id) }));

  const copyText = async () => {
    const link = `${window.location.origin}${receiptPath(monthKey, primaryId)}`;
    const st = buildStatement(students, primaryId, monthKey, calc);
    if (!st) return;
    const text = statementText(st, monthKey, settings, settings.shareLink ? link : undefined);
    try {
      await navigator.clipboard.writeText(text);
      toast.success('안내문을 복사했습니다. 카카오톡에 붙여넣기 하세요.');
    } catch {
      window.prompt('아래 내용을 복사하세요', text);
    }
  };

  const paidAt = family.members.map((m) => m.record.paidAt).filter(Boolean).sort().pop();
  const issuedAt = family.members.map((m) => m.issued?.issuedAt).filter(Boolean).sort().pop();

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        wide
        title={`${family.name} · ${monthName(monthKey)} 수업료`}
        description={familyTagline(family)}
        footer={
          <div className="flex gap-2">
            <Button variant="outline" size="lg" className="flex-1" onClick={() => navigate(receiptPath(monthKey, primaryId))}>
              <FileText className="h-4 w-4" /> 명세서·이미지
            </Button>
            <Button variant="outline" size="lg" className="flex-1" onClick={copyText}>
              <Copy className="h-4 w-4" /> 문자 복사
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* 합계 */}
          <div className="rounded-2xl bg-stone-900 p-4 text-white">
            <div className="flex items-baseline justify-between">
              <div className="text-sm text-white/70">{family.issued ? '청구 금액 (발송 금액)' : '청구 금액'}</div>
              <div className="text-2xl font-extrabold tabular-nums">{won(family.due)}</div>
            </div>
            <div className="mt-1 text-xs text-white/60">
              청구 시간 {duration(family.billableMinutes)}
              {issuedAt && ` · ${dotDate(toDateKey(new Date(issuedAt)))} 발송`}
              {paidAt && ` · ${dotDate(paidAt)} 입금`}
            </div>
            {family.changedAfterIssue !== 0 && (
              <div className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-[13px]">
                발송 후 변동 <b>{signedWon(family.changedAfterIssue)}</b> → {monthName(shiftMonth(monthKey, 1))} 수업료에 자동 반영됩니다
              </div>
            )}
          </div>

          {family.members.map((m) => (
            <MemberBlock
              key={m.student.id}
              m={m}
              onToggle={(date) => toggleSession(m, date)}
              onAddMakeup={() =>
                setEventSheet({
                  studentId: m.student.id,
                  type: 'makeup',
                  date: monthKeyOf(todayKey()) === monthKey ? todayKey() : `${monthKey}-01`,
                })
              }
              onEditEvent={(e) => setEventSheet({ edit: { studentId: m.student.id, event: e } })}
              onRemoveAdjustment={(id) => removeAdjustment(m.student.id, id)}
            />
          ))}

          {/* 조정 항목 */}
          {adjOpen ? (
            <div className="space-y-3 rounded-2xl border border-stone-200 p-4">
              <div className="text-sm font-extrabold">금액 조정 항목</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['교재비', 'plus'],
                  ['특강비', 'plus'],
                  ['형제 할인', 'minus'],
                  ['할인', 'minus'],
                  ['선납 차감', 'minus'],
                ].map(([l, sign]) => (
                  <button
                    key={l}
                    onClick={() => {
                      setAdjLabel(l);
                      setAdjSign(sign as 'plus' | 'minus');
                    }}
                    className={cx('rounded-lg px-2.5 py-1.5 text-[13px] font-semibold', adjLabel === l ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600')}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <input className={inputClass} value={adjLabel} onChange={(e) => setAdjLabel(e.target.value)} placeholder="항목 이름" />
              <div className="flex gap-2">
                <Segmented
                  value={adjSign}
                  onChange={setAdjSign}
                  options={[
                    { value: 'plus', label: '+ 추가' },
                    { value: 'minus', label: '− 차감' },
                  ]}
                />
                <AmountInput className="flex-1" value={adjAmount} onChange={setAdjAmount} placeholder="금액" />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setAdjOpen(false)}>
                  취소
                </Button>
                <Button variant="dark" className="flex-1" onClick={addAdjustment}>
                  추가
                </Button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAdjOpen(true)} className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-300 py-3 text-sm font-bold text-stone-500">
              <Plus className="h-4 w-4" /> 교재비 · 할인 등 금액 조정
            </button>
          )}

          {/* 발송 / 입금 */}
          <div className="space-y-3 rounded-2xl border border-stone-200 p-4">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-stone-500" />
              <div className="flex-1 text-sm font-extrabold">학부모 발송</div>
              {family.issued ? (
                <span className="text-xs font-bold text-emerald-600">발송 완료</span>
              ) : (
                <span className="text-xs font-bold text-stone-400">미발송</span>
              )}
            </div>
            {family.issued ? (
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={issue}>
                  현재 금액으로 다시 발송
                </Button>
                <Button variant="ghost" onClick={unissue}>
                  <Undo2 className="h-4 w-4" /> 취소
                </Button>
              </div>
            ) : (
              <Button variant="primary" className="w-full" onClick={issue}>
                발송 완료로 표시 (금액 확정)
              </Button>
            )}
            <p className="text-xs text-stone-500">발송 후 생긴 결석·보충은 이 달 금액을 바꾸지 않고 다음 달 수업료에서 정산됩니다.</p>
          </div>

          <div className="space-y-3 rounded-2xl border border-stone-200 p-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-stone-500" />
              <div className="flex-1 text-sm font-extrabold">입금 확인</div>
              {family.paid && <span className="text-xs font-bold text-emerald-600">{paidAt && dotDate(paidAt)} 입금</span>}
            </div>
            {family.paid ? (
              <Button variant="ghost" className="w-full" onClick={unpay}>
                <Undo2 className="h-4 w-4" /> 입금 확인 취소
              </Button>
            ) : (
              <>
                <div className="flex gap-2">
                  <input type="date" className={cx(inputClass, 'flex-1')} value={payDate} onChange={(e) => e.target.value && setPayDate(e.target.value)} />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as 'transfer' | 'card' | 'cash')}
                    className="h-12 rounded-xl border border-stone-200 bg-white px-3 text-base font-semibold"
                  >
                    <option value="transfer">계좌이체</option>
                    <option value="card">카드</option>
                    <option value="cash">현금</option>
                  </select>
                </div>
                <Button variant="dark" className="w-full" onClick={pay}>
                  {won(family.due)} 입금 확인
                </Button>
              </>
            )}
          </div>
        </div>
      </Sheet>

      <EventSheet open={eventSheet !== null} onOpenChange={(o) => !o && setEventSheet(null)} {...(eventSheet || {})} />
    </>
  );
}

function MemberBlock({
  m,
  onToggle,
  onAddMakeup,
  onEditEvent,
  onRemoveAdjustment,
}: {
  m: StudentMonth;
  onToggle: (date: string) => void;
  onAddMakeup: () => void;
  onEditEvent: (e: LessonEvent) => void;
  onRemoveAdjustment: (id: string) => void;
}) {
  const asOf = asOfDate(m);
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <div className="text-base font-extrabold">
          {m.student.subject} <span className="text-sm font-semibold text-stone-500">시간당 {won(m.rate)}</span>
        </div>
        <div className="text-base font-extrabold tabular-nums">{won(m.due)}</div>
      </div>

      {!m.ready && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">시간표·단가가 설정되지 않아 계산할 수 없습니다. 학생 정보에서 설정해주세요.</div>
      )}

      {/* 정규 수업 날짜: 눌러서 결석 ↔ 출석 */}
      <div>
        <div className="mb-1.5 text-xs font-bold text-stone-500">정규 수업 · 날짜를 누르면 결석 처리</div>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
          {m.sessions.map((s) => (
            <button
              key={s.date}
              onClick={() => onToggle(s.date)}
              className={cx(
                'rounded-xl border px-1 py-2 text-center',
                s.status === 'held' && (s.date > asOf ? 'border-dashed border-stone-300 bg-white' : 'border-stone-200 bg-white'),
                s.status === 'absent' && 'border-rose-300 bg-rose-50 text-rose-600',
                s.status === 'cancel' && 'border-amber-300 bg-amber-50 text-amber-700',
                s.status === 'partial' && 'border-orange-300 bg-orange-50 text-orange-700',
              )}
            >
              <div className={cx('text-[13px] font-extrabold tabular-nums', (s.status === 'absent' || s.status === 'cancel') && 'line-through')}>
                {shortDate(s.date)}
              </div>
              <div className="text-[11px] font-semibold opacity-80">
                {s.status === 'held'
                  ? s.date > asOf
                    ? `예정 ${durationShort(s.scheduledMinutes)}`
                    : durationShort(s.scheduledMinutes)
                  : s.status === 'partial'
                    ? `−${durationShort(s.deductedMinutes)}`
                    : s.status === 'cancel'
                      ? '휴강'
                      : '결석'}
              </div>
            </button>
          ))}
        </div>
        {m.sessions.length === 0 && <div className="text-sm text-stone-400">이 달 정규 수업이 없습니다</div>}
      </div>

      {/* 보충 */}
      <div className="space-y-1.5">
        {m.makeups.map((e) => (
          <button key={e.id} onClick={() => onEditEvent(e)} className="flex w-full items-center gap-2 rounded-xl bg-sky-50 px-3 py-2.5 text-left text-sm">
            <span className="font-extrabold text-sky-700">보충</span>
            <span className="font-semibold tabular-nums">{shortDate(e.date)}</span>
            {e.memo && <span className="truncate text-stone-500">{e.memo}</span>}
            {hasOwnRate(e, m.rate) && (
              <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-sky-700">시간당 {num(e.rate!)}원</span>
            )}
            <span className="ml-auto font-extrabold text-sky-700 tabular-nums">+{duration(e.minutes)}</span>
          </button>
        ))}
        <button onClick={onAddMakeup} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-300 py-2.5 text-sm font-bold text-sky-700">
          <Plus className="h-4 w-4" /> 보충 수업 추가
        </button>
      </div>

      {m.ignored.length > 0 && (
        <div className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            정규 수업이 없는 날의 결석 기록 {m.ignored.length}건은 계산에서 제외했습니다 ({m.ignored.map((e) => shortDate(e.date)).join(', ')}).
            <div className="mt-1 flex flex-wrap gap-1">
              {m.ignored.map((e) => (
                <button key={e.id} onClick={() => onEditEvent(e)} className="rounded-md bg-white px-2 py-0.5 font-bold underline">
                  {shortDate(e.date)} 수정
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 계산식 */}
      <div className="rounded-2xl bg-stone-50 p-4 text-sm">
        <Line label={`정규 수업 ${m.sessions.length}회`} value={duration(m.scheduledMinutes)} />
        {m.absentMinutes > 0 && <Line label="결석" value={`−${duration(m.absentMinutes)}`} tone="red" />}
        {m.cancelMinutes > 0 && <Line label="휴강" value={`−${duration(m.cancelMinutes)}`} tone="amber" />}
        {m.makeupMinutes > 0 && <Line label={`보충 ${m.makeups.length}회`} value={`+${duration(m.makeupMinutes)}`} tone="blue" />}
        <div className="my-2 border-t border-stone-200" />
        <Line label="청구 시간" value={duration(m.billableMinutes)} bold />
        {displayPriceLines(m).map((l, i) =>
          l.makeup ? (
            <Line
              key={l.makeup.id}
              label={`보충 ${shortDate(l.makeup.date)} ${duration(l.minutes)} × 보충 단가 ${num(l.rate)}원`}
              value={won(l.shown)}
              tone="blue"
            />
          ) : (
            <Line
              key={`regular-${i}`}
              label={m.priceLines.length > 1 ? `${duration(l.minutes)} × 시간당 ${num(l.rate)}원` : `× 시간당 ${num(l.rate)}원`}
              value={won(l.shown)}
            />
          ),
        )}
        {m.roundingDiff !== 0 && <Line label="단수 정리" value={signedWon(m.roundingDiff)} />}
        {m.adjustments.map((a) => (
          <div key={a.id} className="flex items-center justify-between py-0.5">
            <span className="flex items-center gap-1.5 text-stone-600">
              {a.label}
              <button onClick={() => onRemoveAdjustment(a.id)} className="text-stone-400" aria-label="조정 항목 삭제">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </span>
            <span className="font-bold tabular-nums">{signedWon(a.amount)}</span>
          </div>
        ))}
        {m.carryIn !== 0 && m.carryFrom && (
          <Line
            label={`${monthName(m.carryFrom.monthKey)} 정산 차액${m.carryFrom.events.length ? ` (${m.carryFrom.events.map((e) => shortDate(e.date)).join(', ')})` : ''}`}
            value={signedWon(m.carryIn)}
          />
        )}
        {m.changedAfterIssue !== 0 && (
          <Line
            label={`발송 금액 유지 (차액 ${signedWon(m.changedAfterIssue)}은 ${monthName(shiftMonth(m.monthKey, 1))}에 정산)`}
            value={signedWon(-m.changedAfterIssue)}
            tone="amber"
          />
        )}
        <div className="my-2 border-t border-stone-200" />
        <Line label={m.issued ? '청구 금액 (발송 확정)' : '청구 금액'} value={won(m.due)} bold />
      </div>
    </div>
  );
}

function Line({ label, value, tone, bold }: { label: string; value: string; tone?: 'red' | 'blue' | 'amber'; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className={cx('text-stone-600', bold && 'font-extrabold text-stone-900')}>{label}</span>
      <span
        className={cx(
          'tabular-nums',
          bold ? 'font-extrabold' : 'font-bold',
          tone === 'red' && 'text-rose-600',
          tone === 'blue' && 'text-sky-700',
          tone === 'amber' && 'text-amber-700',
        )}
      >
        {value}
      </span>
    </div>
  );
}
