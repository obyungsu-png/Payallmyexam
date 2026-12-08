import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AlertTriangle, Download, Receipt as ReceiptIcon, Send } from 'lucide-react';
import type { SchoolType } from '../types';
import { useStore } from '../data/store';
import { diffDays, sendDateOf, shortDate, todayKey, toMonthKey, dotDate } from '../lib/dates';
import { duration, won } from '../lib/format';
import { gradeLabel, gradeOrder, schoolOrder, SCHOOL_LABEL } from '../lib/school';
import { computeMonthAll, computeStudentMonth, groupFamilies, snapshotOf, type FamilyMonth } from '../lib/tuition';
import { needsMigration } from '../lib/migration';
import { monthName } from '../lib/statement';
import { Button, Card, Chip, cx, Empty, MonthNav, PageHeader, Segmented } from '../components/kit';
import { FamilySheet } from '../components/FamilySheet';
import { StaleRateBanner } from '../components/StaleRateBanner';

type Scope = 'all' | SchoolType;
type StatusFilter = 'all' | 'unissued' | 'unpaid' | 'paid';

const MONTH_STORAGE_KEY = 'pay_billing_month_v1';

export function Billing() {
  const { students, settings, calc, loading, mutateMany } = useStore();
  const [params] = useSearchParams();
  const [month, setMonth] = useState(() => {
    const fromUrl = params.get('month');
    if (fromUrl && /^\d{4}-\d{2}$/.test(fromUrl)) return fromUrl;
    try {
      const saved = localStorage.getItem(MONTH_STORAGE_KEY);
      if (saved && /^\d{4}-\d{2}$/.test(saved)) return saved;
    } catch {
      // 저장소를 사용할 수 없으면 이번 달로 시작
    }
    return toMonthKey(new Date());
  });
  useEffect(() => {
    try {
      localStorage.setItem(MONTH_STORAGE_KEY, month);
    } catch {
      // 선택한 월은 저장소가 없어도 현재 화면에서 유지
    }
  }, [month]);
  const [scope, setScope] = useState<Scope>('all');
  const [grade, setGrade] = useState<string>('');
  const [status, setStatus] = useState<StatusFilter>(() => {
    const s = params.get('status');
    return s === 'unissued' || s === 'unpaid' || s === 'paid' ? s : 'all';
  });
  const [openKey, setOpenKey] = useState<string | null>(null);

  const families = useMemo(() => {
    const ready = students.filter((s) => !needsMigration(s));
    return groupFamilies(computeMonthAll(ready, month, calc));
  }, [students, month, calc]);

  const unconverted = students.filter(needsMigration).length;
  const scoped = families.filter((f) => scope === 'all' || f.primary.schoolType === scope);
  const grades = Array.from(new Set(scoped.map((f) => f.primary.grade || ''))).sort((a, b) => gradeOrder(a) - gradeOrder(b));
  const visible = scoped
    .filter((f) => !grade || (f.primary.grade || '') === grade)
    .filter((f) =>
      status === 'all' ? true : status === 'unissued' ? !f.issued : status === 'unpaid' ? f.issued && !f.paid : f.paid,
    );

  // 학교 → 학년 묶음과 소계
  const sections = useMemo(() => {
    const bySchool = new Map<string, Map<string, FamilyMonth[]>>();
    for (const f of visible) {
      const school = f.primary.schoolType || 'z';
      const g = f.primary.grade || '';
      if (!bySchool.has(school)) bySchool.set(school, new Map());
      const m = bySchool.get(school)!;
      m.set(g, [...(m.get(g) || []), f]);
    }
    return Array.from(bySchool.entries())
      .sort(([a], [b]) => schoolOrder(a as SchoolType) - schoolOrder(b as SchoolType))
      .map(([school, gradesMap]) => ({
        school: school === 'z' ? undefined : (school as SchoolType),
        grades: Array.from(gradesMap.entries())
          .sort(([a], [b]) => gradeOrder(a) - gradeOrder(b))
          .map(([g, list]) => ({ grade: g, list: list.sort((a, b) => a.name.localeCompare(b.name, 'ko')) })),
      }));
  }, [visible]);

  const sum = (list: FamilyMonth[]) => list.reduce((s, f) => s + f.due, 0);
  const totalDue = sum(scoped);
  const paidSum = sum(scoped.filter((f) => f.paid));
  const issuedCount = scoped.filter((f) => f.issued).length;
  const paidCount = scoped.filter((f) => f.paid).length;
  const unissued = scoped.filter((f) => !f.issued && f.ready && f.due !== 0);
  const sendDate = sendDateOf(month, settings.sendOffsetDays);
  const dday = diffDays(todayKey(), sendDate);
  const openFamily = families.find((f) => f.key === openKey) || null;

  const issueAll = async () => {
    if (unissued.length === 0) return;
    if (!window.confirm(`${unissued.length}명의 ${monthName(month)} 수업료를 현재 금액으로 확정하고 발송 완료로 표시할까요?`)) return;
    const now = new Date().toISOString();
    const ids = unissued.flatMap((f) => f.members.map((m) => m.student.id));
    const ok = await mutateMany(ids, (s) => {
      if (s.months?.[month]?.issued) return null;
      const live = computeStudentMonth(s, month, calc);
      return { months: { ...(s.months || {}), [month]: { ...(s.months?.[month] || {}), issued: snapshotOf(live, now) } } };
    });
    if (ok) toast.success(`${unissued.length}명 발송 완료로 표시했습니다`);
  };

  const exportCsv = () => {
    const header = ['학교', '학교명', '학년', '이름', '과목', '시간당 단가', '정규 시간', '결석', '휴강', '보충', '청구 시간', '수업료', '조정', '전월 차액', '청구 금액', '발송', '입금일'];
    const h = (m: number) => (m / 60).toFixed(2);
    const rows = visible.flatMap((f) =>
      f.members.map((m) => [
        m.student.schoolType ? SCHOOL_LABEL[m.student.schoolType] : '',
        m.student.schoolName || '',
        m.student.grade || '',
        m.student.displayName,
        m.student.subject,
        m.rate,
        h(m.scheduledMinutes),
        h(m.absentMinutes),
        h(m.cancelMinutes),
        h(m.makeupMinutes),
        h(m.billableMinutes),
        m.tuition,
        m.adjustmentTotal,
        m.carryIn,
        m.due,
        m.issued ? dotDate(m.issued.issuedAt.slice(0, 10)) : '',
        m.record.paidAt ? dotDate(m.record.paidAt) : '',
      ]),
    );
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `수업료_${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <PageHeader title="정산" right={<MonthNav month={month} onChange={(m) => { setMonth(m); setGrade(''); }} />} />

      {/* 요약 */}
      <div className="rounded-3xl bg-stone-900 p-5 text-white">
        <div className="flex items-center justify-between text-sm text-white/70">
          <span>
            {monthName(month)} 청구 합계{scope !== 'all' && ` · ${SCHOOL_LABEL[scope]}`}
          </span>
          <span>
            발송일 {shortDate(sendDate)}
            {dday > 0 ? ` · D-${dday}` : dday === 0 ? ' · 오늘' : ''}
          </span>
        </div>
        <div className="mt-1 text-[32px] leading-tight font-extrabold tracking-tight tabular-nums">{won(totalDue)}</div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Stat label="학생" value={`${scoped.length}명`} />
          <Stat label="발송" value={`${issuedCount}/${scoped.length}`} />
          <Stat label="입금" value={`${paidCount}/${scoped.length}`} sub={won(paidSum)} />
        </div>
        {totalDue - paidSum > 0 && paidCount > 0 && (
          <div className="mt-3 text-right text-xs text-white/60">미입금 {won(totalDue - paidSum)}</div>
        )}
      </div>

      {unconverted > 0 && (
        <Link to="/students/convert" className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span className="flex-1">
            시간제로 전환하지 않은 학생 <b>{unconverted}명</b>은 정산에서 빠져 있습니다.
          </span>
          <b>전환하기</b>
        </Link>
      )}

      <StaleRateBanner />

      {(!settings.academyName || !settings.bankAccount) && (
        <Link to="/settings" className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
          <ReceiptIcon className="h-5 w-5 shrink-0 text-stone-400" />
          <span className="flex-1">설정에서 학원 이름·입금 계좌를 입력하면 명세서에 함께 표시됩니다.</span>
          <b>입력하기</b>
        </Link>
      )}

      {/* 필터 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={scope}
            onChange={(v) => {
              setScope(v);
              setGrade('');
            }}
            options={[
              { value: 'all', label: '전체' },
              { value: 'korean', label: '한국학교' },
              { value: 'international', label: '국제학교' },
            ]}
          />
          <Segmented
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: '전체' },
              { value: 'unissued', label: '미발송' },
              { value: 'unpaid', label: '미입금' },
              { value: 'paid', label: '입금' },
            ]}
          />
        </div>
        {grades.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
            <Chip active={!grade} onClick={() => setGrade('')} className="py-1.5">
              전 학년
            </Chip>
            {grades.map((g) => (
              <Chip key={g || 'none'} active={grade === g} onClick={() => setGrade(g)} className="py-1.5">
                {gradeLabel(g)}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {/* 목록 */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : sections.length === 0 ? (
        <Card>
          <Empty icon={<ReceiptIcon className="h-12 w-12" />} title="정산할 학생이 없습니다">
            필터를 바꾸거나 학생을 등록해주세요
          </Empty>
        </Card>
      ) : (
        <div className="space-y-6">
          {sections.map((sec) => {
            const all = sec.grades.flatMap((g) => g.list);
            return (
              <section key={sec.school || 'none'} className="space-y-3">
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="flex items-center gap-2 text-lg font-extrabold">
                    {sec.school ? SCHOOL_LABEL[sec.school] : '학교 미지정'}
                    <span className="text-sm font-semibold text-stone-500">{all.length}명</span>
                  </h2>
                  <div className="text-base font-extrabold tabular-nums">{won(sum(all))}</div>
                </div>
                {sec.grades.map((g) => (
                  <div key={g.grade || 'none'}>
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[13px]">
                      <span className="font-bold text-stone-600">
                        {gradeLabel(g.grade)} · {g.list.length}명 · {duration(g.list.reduce((s, f) => s + f.billableMinutes, 0))}
                      </span>
                      <span className="font-bold text-stone-600 tabular-nums">{won(sum(g.list))}</span>
                    </div>
                    <Card className="divide-y divide-stone-100 overflow-hidden">
                      {g.list.map((f) => (
                        <FamilyRow key={f.key} f={f} onClick={() => setOpenKey(f.key)} />
                      ))}
                    </Card>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {/* 일괄 작업 */}
      {scoped.length > 0 && (
        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          <Button variant="primary" size="lg" className="flex-1" onClick={issueAll} disabled={unissued.length === 0}>
            <Send className="h-4 w-4" /> {unissued.length > 0 ? `미발송 ${unissued.length}명 발송 완료 처리` : '모두 발송 완료'}
          </Button>
          <Button variant="outline" size="lg" onClick={exportCsv}>
            <Download className="h-4 w-4" /> 엑셀(CSV)
          </Button>
        </div>
      )}

      <FamilySheet family={openFamily} monthKey={month} open={openFamily !== null} onOpenChange={(o) => !o && setOpenKey(null)} />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-2 py-2.5">
      <div className="text-[11px] text-white/60">{label}</div>
      <div className="text-base font-extrabold tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-white/50 tabular-nums">{sub}</div>}
    </div>
  );
}

function FamilyRow({ f, onClick }: { f: FamilyMonth; onClick: () => void }) {
  const subjects = f.members.map((m) => m.student.subject).join(' · ');
  const sessions = f.members.reduce((s, m) => s + m.sessions.length, 0);
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-stone-50 active:bg-stone-100">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-bold">{f.name}</span>
          <span className="truncate text-sm font-semibold text-stone-500">{subjects}</span>
          {f.primary.endDate && <span className="rounded bg-stone-200 px-1 text-[10px] font-bold text-stone-600">종료</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-stone-500">
          <span>정규 {sessions}회</span>
          {f.absentCount > 0 && <span className="font-bold text-rose-600">결석·휴강 {f.absentCount}</span>}
          {f.makeupCount > 0 && <span className="font-bold text-sky-700">보충 {f.makeupCount}</span>}
          <span className="tabular-nums">{duration(f.billableMinutes)}</span>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[15px] font-extrabold tabular-nums">{won(f.due)}</div>
        <div className="mt-0.5 flex justify-end gap-1">
          {f.changedAfterIssue !== 0 && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">변동</span>}
          <StatusPill f={f} />
        </div>
      </div>
    </button>
  );
}

function StatusPill({ f }: { f: FamilyMonth }) {
  if (f.paid) return <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">입금</span>;
  if (f.partiallyPaid) return <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">일부 입금</span>;
  if (f.issued) return <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">발송</span>;
  return <span className={cx('rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500')}>미발송</span>;
}

