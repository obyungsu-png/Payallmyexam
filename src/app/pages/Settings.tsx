import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import type { SchoolType, Student } from '../types';
import { useStore } from '../data/store';
import { monthLabel, sendDateOf, shiftMonth, shortDate, toMonthKey } from '../lib/dates';
import { won } from '../lib/format';
import { SCHOOL_LABEL } from '../lib/school';
import { FIRST_MONTH, firstOpenMonth, rateDiffersBetween, rateFor, rateHistoryFrom, refreshIssuedSnapshots } from '../lib/tuition';
import { StaleRateBanner } from '../components/StaleRateBanner';
import { needsMigration } from '../lib/migration';
import { footNotesText, type AppSettings } from '../lib/settings';
import type { Rounding } from '../lib/tuition';
import { AmountInput, Button, Card, Field, inputClass, PageHeader, Segmented } from '../components/kit';

export function Settings() {
  const { settings, updateSettings, students, calc, mutateMany } = useStore();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const thisMonth = toMonthKey(new Date());
  // 'open' = 학생마다 발송·입금 안 한 달 모두
  const [applyFrom, setApplyFrom] = useState<string>(FIRST_MONTH);
  const fromFor = (s: Student) => (applyFrom === 'open' ? firstOpenMonth(s) : applyFrom);

  useEffect(() => setDraft(settings), [settings]);

  const set = (patch: Partial<AppSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const save = async () => {
    await updateSettings(draft);
    toast.success('설정을 저장했습니다');
  };

  // 기본 단가가 바뀐 학교의 (예외가 아닌) 학생들에게 새 단가 적용
  const rateTargets = (type: SchoolType) =>
    students.filter(
      (s) =>
        !needsMigration(s) &&
        s.schoolType === type &&
        !s.customRate &&
        rateDiffersBetween(s, fromFor(s), shiftMonth(thisMonth, 1), draft.defaultRates[type]),
    );

  const applyRates = async (type: SchoolType) => {
    const targets = rateTargets(type);
    if (targets.length === 0) return;
    const rate = draft.defaultRates[type];
    const when = applyFrom === FIRST_MONTH ? '모든 달에' : applyFrom === 'open' ? '발송·입금 안 한 달 모두' : `${monthLabel(applyFrom)}부터`;
    if (!window.confirm(`${SCHOOL_LABEL[type]} 학생 ${targets.length}명의 시간당 단가를 ${when} ${won(rate)}으로 바꿀까요?\n(예외 단가 학생은 제외)`)) return;
    await updateSettings(draft);
    const ok = await mutateMany(
      targets.map((s) => s.id),
      (s) => {
        const rateHistory = rateHistoryFrom(s, fromFor(s), rate);
        const hourlyRate = rateFor({ ...s, rateHistory }, thisMonth);
        const refreshed = refreshIssuedSnapshots({ ...s, rateHistory, hourlyRate }, calc);
        return { rateHistory, hourlyRate, months: refreshed.months };
      },
    );
    if (ok) toast.success(`${targets.length}명 단가를 변경했습니다`);
  };

  const unconverted = students.filter(needsMigration).length;

  return (
    <div className="space-y-5 pb-10">
      <PageHeader title="설정" sub="모든 기기(휴대폰·PC)에 함께 적용됩니다" />

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-extrabold">학원 정보 · 명세서에 표시</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="학원 이름">
            <input className={inputClass} value={draft.academyName} onChange={(e) => set({ academyName: e.target.value })} placeholder="예: 세계로 학원" />
          </Field>
          <Field label="선생님 이름">
            <input className={inputClass} value={draft.teacherName} onChange={(e) => set({ teacherName: e.target.value })} />
          </Field>
          <Field label="연락처">
            <input className={inputClass} type="tel" value={draft.academyPhone} onChange={(e) => set({ academyPhone: e.target.value })} placeholder="010-0000-0000" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="은행">
            <input className={inputClass} value={draft.bankName} onChange={(e) => set({ bankName: e.target.value })} placeholder="예: 국민은행" />
          </Field>
          <Field label="계좌번호">
            <input className={inputClass} inputMode="numeric" value={draft.bankAccount} onChange={(e) => set({ bankAccount: e.target.value })} />
          </Field>
          <Field label="예금주">
            <input className={inputClass} value={draft.bankHolder} onChange={(e) => set({ bankHolder: e.target.value })} />
          </Field>
        </div>
        <PayQrField
          value={draft.payQr}
          show={draft.showPayQr}
          onChange={(payQr) => set({ payQr })}
          onShow={(showPayQr) => set({ showPayQr })}
        />
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 px-4 py-3">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 accent-stone-900"
            checked={draft.shareLink}
            onChange={(e) => set({ shareLink: e.target.checked })}
          />
          <span className="text-sm">
            <b>안내문에 명세서 링크 넣기</b>
            <span className="mt-0.5 block text-xs text-stone-500">
              링크를 받은 사람은 이 앱의 다른 화면(다른 학생 정보)도 열 수 있습니다. 학부모에게는 명세서 화면의 "이미지"로 보내는 것을 권장합니다.
            </span>
          </span>
        </label>
        <Field label="추가 안내 (명세서 맨 아래 문구)" hint="한 줄에 하나씩 · 명세서 화면에서도 고칠 수 있어요">
          <textarea
            className="min-h-[120px] w-full rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-base leading-relaxed outline-none focus:border-stone-900"
            value={footNotesText(draft)}
            onChange={(e) => set({ footNotes: e.target.value.slice(0, 1000) })}
          />
        </Field>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-extrabold">수업료 계산</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['korean', 'international'] as const).map((t) => (
            <Field key={t} label={`${SCHOOL_LABEL[t]} 시간당 단가`}>
              <AmountInput value={draft.defaultRates[t]} onChange={(v) => set({ defaultRates: { ...draft.defaultRates, [t]: v || 0 } })} />
              {rateTargets(t).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
                  <span className="flex-1">
                    기존 학생 {rateTargets(t).length}명은 다른 단가입니다
                  </span>
                  <select value={applyFrom} onChange={(e) => setApplyFrom(e.target.value)} className="h-9 rounded-lg border border-amber-200 bg-white px-2 text-sm">
                    <option value={FIRST_MONTH}>이전 달 포함 모든 달</option>
                    <option value="open">발송 안 한 달 모두</option>
                    {[0, 1].map((n) => (
                      <option key={n} value={shiftMonth(thisMonth, n)}>
                        {monthLabel(shiftMonth(thisMonth, n))}부터
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="dark" onClick={() => applyRates(t)}>
                    일괄 적용
                  </Button>
                </div>
              )}
            </Field>
          ))}
        </div>
        <p className="text-xs text-stone-500">새 학생을 등록할 때 자동으로 들어가는 단가입니다. 예외 학생은 학생 정보에서 "예외 단가"로 따로 정합니다.</p>
        <StaleRateBanner />

        <Field label="수업료 발송일">
          <div className="flex items-center gap-3">
            <span className="text-sm text-stone-600">말일</span>
            <button
              onClick={() => set({ sendOffsetDays: Math.max(0, draft.sendOffsetDays - 1) })}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200"
              aria-label="하루 줄이기"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center text-lg font-extrabold tabular-nums">{draft.sendOffsetDays}</span>
            <button
              onClick={() => set({ sendOffsetDays: Math.min(10, draft.sendOffsetDays + 1) })}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200"
              aria-label="하루 늘리기"
            >
              <Plus className="h-4 w-4" />
            </button>
            <span className="text-sm text-stone-600">일 전 · 이번 달 {shortDate(sendDateOf(thisMonth, draft.sendOffsetDays))}</span>
          </div>
        </Field>

        <Field label="원 단위 정리" hint="80분 수업처럼 나누어떨어지지 않을 때">
          <Segmented
            full
            size="sm"
            value={String(draft.rounding)}
            onChange={(v) => set({ rounding: Number(v) as Rounding })}
            options={[
              { value: '1', label: '1원 (반올림)' },
              { value: '10', label: '10원 미만 버림' },
              { value: '100', label: '100원 미만 버림' },
              { value: '1000', label: '1,000원 미만 버림' },
            ]}
          />
        </Field>
      </Card>

      {unconverted > 0 && (
        <Link to="/students/convert" className="flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-900">
          기존 학생 {unconverted}명 시간제 전환
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}

      <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-4">
        <Button variant="dark" size="lg" className="w-full shadow-lg" onClick={save} disabled={!dirty}>
          {dirty ? '설정 저장' : '저장됨'}
        </Button>
      </div>
    </div>
  );
}

/** 위챗 收款码 올리기 — 작게 줄여서 설정에 저장 (모든 기기 공유) */
function PayQrField({ value, show, onChange, onShow }: { value: string; show: boolean; onChange: (v: string) => void; onShow: (v: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await shrinkImage(file, 520));
    } catch {
      toast.error('이미지를 읽지 못했습니다');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-stone-200 px-4 py-3">
      <div className="flex items-start gap-4">
        <label className="flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-stone-300 bg-stone-50 text-center text-xs whitespace-pre-line text-stone-400">
          {value ? <img src={value} alt="收款码" className="h-full w-full object-contain" /> : busy ? '읽는 중…' : '收款码\n올리기'}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <div className="min-w-0 flex-1 text-sm">
          <b>위챗 收款码 (QR)</b>
          <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">
            위챗 我 → 服务 → 收付款 → 二维码收款 → 保存收款码 로 저장한 이미지를 올리세요. 납부 전 명세서 아래에 들어가고, 학부모는 이미지를 길게 눌러 바로 결제할 수 있습니다.
          </span>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input type="checkbox" className="h-4 w-4 accent-stone-900" checked={show} onChange={(e) => onShow(e.target.checked)} />
              명세서에 넣기
            </label>
            {value && (
              <button type="button" onClick={() => onChange('')} className="text-xs font-bold text-rose-600">
                QR 지우기
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 긴 변을 max 픽셀로 줄인 PNG data URL (QR이 흐려지지 않게 PNG 유지) */
function shrinkImage(file: File, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('canvas'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('load'));
    };
    img.src = url;
  });
}
