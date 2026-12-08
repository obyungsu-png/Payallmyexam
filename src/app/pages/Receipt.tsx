import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeft, ChevronDown, Copy, ImageDown, Loader2, MessageSquareText, Printer } from 'lucide-react';
import { useStore } from '../data/store';
import { dotDate, shiftMonth, shortDate, toDateKey, todayKey } from '../lib/dates';
import { duration, num, signedWon, won } from '../lib/format';
import { displayPriceLines, receiptNo, type StudentMonth } from '../lib/tuition';
import { buildStatement, changeRows, familyTagline, monthName, periodLabel, plannedNote, statementText, teacherNoteOf, weekdayGroups } from '../lib/statement';
import { cx } from '../components/kit';
import { downloadBlob, elementToJpeg, elementToPng, shareOrDownload } from '../lib/snapshot';
import { DEFAULT_FOOT_NOTES, footNoteLines, footNotesText } from '../lib/settings';

const PAY_METHOD = { transfer: '계좌이체', card: '카드', cash: '현금' } as const;

export function Receipt() {
  const { month = '', id = '' } = useParams();
  const { students, settings, calc, loading } = useStore();
  const studentId = decodeURIComponent(id);

  const st = useMemo(() => buildStatement(students, studentId, month, calc), [students, studentId, month, calc]);
  const savedTeacherNote = st ? teacherNoteOf(st.family) : '';
  const [teacherNote, setTeacherNote] = useState(savedTeacherNote);
  useEffect(() => setTeacherNote(savedTeacherNote), [savedTeacherNote, studentId, month]);

  // 이미지는 미리 만들어 둡니다 (휴대폰 공유 시트는 누르는 즉시 열어야 해서)
  const articleRef = useRef<HTMLElement>(null);
  const imageRef = useRef<{ blob: Blob; ver: number } | null>(null);
  const verRef = useRef(0);
  const [imageBusy, setImageBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState<'png' | 'jpeg' | null>(null);
  useEffect(() => {
    const ver = ++verRef.current;
    imageRef.current = null;
    if (!st) return;
    const t = window.setTimeout(async () => {
      try {
        await document.fonts?.ready;
        if (!articleRef.current || ver !== verRef.current) return;
        const blob = await elementToPng(articleRef.current);
        if (ver === verRef.current) imageRef.current = { blob, ver };
      } catch {
        /* 누를 때 다시 시도 */
      }
    }, 700);
    return () => window.clearTimeout(t);
  }, [st, settings, teacherNote]);

  useEffect(() => {
    if (!st) return;
    const previousTitle = document.title;
    document.title = `${monthName(month)} ${st.family.name}`;
    return () => {
      document.title = previousTitle;
    };
  }, [st, month]);

  if (loading) return <div className="flex min-h-dvh items-center justify-center text-stone-400">불러오는 중…</div>;
  if (!st) return <div className="flex min-h-dvh items-center justify-center text-stone-500">명세서를 찾을 수 없습니다</div>;
  const family = st.family;
  const nextMonth = monthName(shiftMonth(month, 1));

  const paid = family.paid;
  const paidAt = family.members.map((m) => m.record.paidAt).filter(Boolean).sort().pop();
  const payMethod = family.members.find((m) => m.record.payMethod)?.record.payMethod;
  const issuedAt = family.members.map((m) => m.issued?.issuedAt).filter(Boolean).sort().pop();
  const issueDate = issuedAt ? toDateKey(new Date(issuedAt)) : todayKey();
  const no = receiptNo(family.primary, month);
  const title = paid ? '수업료 영수증' : '수업료 청구서';
  const note = plannedNote(family, month);
  const footLines = footNoteLines(settings);
  const link = window.location.href;
  const imageName = `${family.name}_${monthName(month)}_${title.replace(' ', '')}`;
  const fileName = `${imageName}.png`;

  const copy = async () => {
    const text = statementText(st, month, settings, settings.shareLink ? link : undefined);
    try {
      await navigator.clipboard.writeText(text);
      toast.success('안내문을 복사했습니다');
    } catch {
      window.prompt('아래 내용을 복사하세요', text);
    }
  };
  const shareImage = async () => {
    if (imageBusy) return;
    let blob = imageRef.current?.ver === verRef.current ? imageRef.current.blob : null;
    if (!blob) {
      if (!articleRef.current) return;
      setImageBusy(true);
      try {
        blob = await elementToPng(articleRef.current);
        imageRef.current = { blob, ver: verRef.current };
      } catch {
        toast.error('이미지를 만들지 못했습니다. 인쇄·PDF를 이용해주세요.');
        return;
      } finally {
        setImageBusy(false);
      }
    }
    const result = await shareOrDownload(blob, fileName, `${family.name} ${monthName(month)} ${title}`);
    if (result === 'downloaded') toast.success('이미지를 저장했습니다. 카카오톡에서 사진으로 보내세요.');
  };

  const downloadImage = async (format: 'png' | 'jpeg') => {
    if (!articleRef.current || downloadBusy) return;
    setDownloadBusy(format);
    try {
      let blob: Blob;
      if (format === 'png') {
        blob = imageRef.current?.ver === verRef.current ? imageRef.current.blob : await elementToPng(articleRef.current);
        imageRef.current = { blob, ver: verRef.current };
      } else {
        blob = await elementToJpeg(articleRef.current);
      }
      const extension = format === 'jpeg' ? 'jpg' : 'png';
      downloadBlob(blob, `${imageName}.${extension}`);
      toast.success(`${extension.toUpperCase()} 파일을 다운로드했습니다. 위챗에서 사진으로 볼 수 있습니다.`);
    } catch {
      toast.error('사진을 다운로드하지 못했습니다. 다시 시도해주세요.');
    } finally {
      setDownloadBusy(null);
    }
  };

  return (
    <div className="min-h-dvh bg-stone-200/70 print:bg-white">
      {/* 도구 막대 (인쇄 시 숨김) */}
      <div className="sticky top-0 z-10 border-b border-stone-300/60 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-[820px] items-center gap-2 px-4">
          <Link to="/billing" className="inline-flex items-center gap-1 rounded-xl px-2 py-2 text-sm font-bold text-stone-600 hover:bg-stone-100">
            <ArrowLeft className="h-4 w-4" /> 정산
          </Link>
          <div className="flex-1" />
          <button onClick={copy} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-sm font-bold">
            <Copy className="h-4 w-4" /> <span className="hidden sm:inline">문자</span> 복사
          </button>
          <button onClick={() => window.print()} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-sm font-bold">
            <Printer className="h-4 w-4" /> <span className="hidden sm:inline">인쇄·PDF</span>
            <span className="sm:hidden">PDF</span>
          </button>
          <button
            onClick={shareImage}
            disabled={imageBusy}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {imageBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />} 이미지
            <span className="hidden sm:inline">저장·공유</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-[820px] px-3 py-5 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-stone-300/70 bg-white px-4 py-3 shadow-sm print:hidden">
          <div className="min-w-[180px] flex-1">
            <div className="text-sm font-extrabold text-stone-800">사진으로 다운로드</div>
            <div className="mt-0.5 text-xs text-stone-500">PNG·JPG 모두 위챗에서 볼 수 있습니다 · 글자와 QR은 PNG 권장</div>
          </div>
          <div className="flex gap-2">
            {(['png', 'jpeg'] as const).map((format) => (
              <button
                key={format}
                type="button"
                onClick={() => downloadImage(format)}
                disabled={downloadBusy !== null}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-sm font-bold text-stone-800 disabled:opacity-50"
              >
                {downloadBusy === format ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}
                {format === 'jpeg' ? 'JPG' : 'PNG'} 다운로드
              </button>
            ))}
          </div>
        </div>
        <NotesPanel
          key={`${studentId}-${month}`}
          ids={family.members.map((m) => m.student.id)}
          month={month}
          teacherNote={savedTeacherNote}
          onTeacherNoteChange={setTeacherNote}
        />
        <article ref={articleRef} className="receipt relative overflow-hidden rounded-xl bg-white px-5 py-7 shadow-sm sm:px-12 sm:py-12 print:rounded-none print:px-0 print:py-0 print:shadow-none">
          {/* 머리말 */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-stone-900 pb-5">
            <div className="min-w-0">
              <div className="text-xl font-black tracking-tight text-stone-900 sm:text-2xl">{monthName(month)}</div>
              <h1 className="mt-1 text-[26px] leading-tight font-black tracking-tight text-stone-900 sm:text-[32px]">{title}</h1>
              <div className="mt-1 text-sm font-semibold text-stone-500">시간제 수업료</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-base font-black text-stone-900 sm:text-lg">{settings.academyName || '학원'}</div>
              {settings.teacherName && <div className="text-xs text-stone-500">{settings.teacherName}</div>}
              {settings.academyPhone && <div className="text-xs text-stone-500 tabular-nums">{settings.academyPhone}</div>}
            </div>
          </header>

          {/* 기본 정보 */}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-stone-200 py-5 text-sm sm:grid-cols-4">
            <Info label="학생" value={family.name} strong />
            <Info label="학교 · 학년" value={familyTagline(family) || '-'} />
            <Info label="청구 기간" value={periodLabel(month)} />
            <Info label="번호" value={no} mono />
            <Info label="과목" value={family.members.map((m) => m.student.subject).join(', ')} />
            <Info label="발행일" value={dotDate(issueDate)} />
            {paid && paidAt ? (
              <Info label="납부일" value={`${dotDate(paidAt)}${payMethod ? ` · ${PAY_METHOD[payMethod]}` : ''}`} />
            ) : (
              <Info label="상태" value={family.issued ? '청구 (납부 대기)' : '예상 금액'} />
            )}
          </dl>

          {/* 과목별 내역 */}
          {family.members.map((m) => (
            <MemberSection key={m.student.id} m={m} />
          ))}

          {/* 합계 */}
          <section className="mt-6 rounded-xl bg-stone-900 px-5 py-4 text-white print:border-2 print:border-stone-900 print:bg-white print:text-stone-900">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold opacity-80">{paid ? '납부 금액' : '청구 금액'}</div>
                <div className="text-xs opacity-60">총 {duration(family.billableMinutes)} 수업</div>
              </div>
              <div className="text-[28px] font-black tabular-nums sm:text-[34px]">{won(paid ? family.members.reduce((s, m) => s + (m.record.paidAmount ?? m.due), 0) : family.due)}</div>
            </div>
          </section>

          {/* 위챗 收款码 (납부 전에만) */}
          {!paid && settings.showPayQr !== false && settings.payQr && (
            <section className="mt-3 flex flex-col items-center gap-4 rounded-xl bg-emerald-50/50 px-5 py-4 sm:flex-row sm:gap-5 print:bg-white print:py-2">
              <img src={settings.payQr} alt="위챗 收款码" className="h-44 w-44 shrink-0 rounded-lg bg-white object-contain p-1 sm:h-52 sm:w-52 print:h-36 print:w-36" />
              <div className="w-full min-w-0 text-sm leading-relaxed sm:w-auto">
                <div className="text-base font-black text-emerald-700">웨이신으로 납부하기</div>
                <div className="mt-1 text-stone-700">
                  ① QR 이미지를 길게 눌러 <b>识别图中二维码</b>
                  <br />② 금액 <b className="tabular-nums">{won(family.due)}</b> 입력
                  <br />③ 备注(메모)에 <b>{family.name}</b> 이름을 적어주세요
                </div>
              </div>
            </section>
          )}

          {family.changedAfterIssue !== 0 && (
            <p className="mt-3 text-xs text-stone-500">
              발행 이후 수업 변동 {signedWon(family.changedAfterIssue)}은 {nextMonth} 수업료에서 정산됩니다.
            </p>
          )}

          {/* 발송 뒤 기록된 변동: 이번 청구 금액은 그대로, 다음 달에 정산 */}
          {st.late.length > 0 && (
            <section className="mt-5 rounded-xl border border-amber-300 bg-amber-50/60 px-5 py-4 text-sm print:bg-white">
              <div className="flex items-baseline justify-between gap-4">
                <div className="font-extrabold text-amber-900">발송 후 변동 · {nextMonth} 수업료에서 정산</div>
                <div className="font-black text-amber-900 tabular-nums">{signedWon(st.lateAmount)}</div>
              </div>
              <ul className="mt-2 space-y-1 text-[13px] text-stone-700">
                {st.late.map(({ subject, event }) => (
                  <li key={event.id} className="flex justify-between gap-4">
                    <span>
                      {shortDate(event.date)} {LATE_LABEL[event.type]}
                      {family.members.length > 1 ? ` · ${subject}` : ''}
                      {event.memo ? <span className="text-stone-500"> ({event.memo})</span> : null}
                    </span>
                    <span className="font-bold tabular-nums">
                      {event.type === 'makeup' ? '+' : '−'}
                      {duration(event.minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 선생님 한마디 */}
          {teacherNote && (
            <section className="mt-5 rounded-xl bg-amber-50 px-5 py-4 print:border print:border-amber-200 print:bg-white">
              <div className="text-xs font-extrabold text-amber-700">선생님 한마디</div>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-stone-800">{teacherNote}</p>
            </section>
          )}

          {/* 입금 안내 */}
          {!paid && settings.bankAccount && (
            <section className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 px-5 py-4 text-sm">
              <div className="font-bold text-stone-500">입금 계좌</div>
              <div className="font-extrabold text-stone-900 tabular-nums">
                {[settings.bankName, settings.bankAccount].filter(Boolean).join(' ')}
                {settings.bankHolder && <span className="ml-1 font-semibold text-stone-500">({settings.bankHolder})</span>}
              </div>
            </section>
          )}

          {/* 안내: 예정 수업 안내(자동) + 추가 안내(한 줄에 하나) */}
          {(note || footLines.length > 0) && (
            <section className="mt-6 space-y-1.5 text-xs leading-relaxed text-stone-500 print:mt-4 print:space-y-1">
              {note && <p>· {note}</p>}
              {footLines.map((line, i) => (
                <p key={i}>· {line}</p>
              ))}
            </section>
          )}

          <footer className="mt-8 flex items-end justify-between border-t border-stone-200 pt-5 print:mt-4 print:pt-3">
            <div className="text-xs text-stone-500">
              위 금액을 {paid ? '정히 영수합니다.' : '청구합니다.'}
              <div className="mt-1 font-bold text-stone-800">
                {dotDate(paid && paidAt ? paidAt : issueDate)} · {settings.academyName || '학원'}
                {settings.teacherName ? ` ${settings.teacherName}` : ''}
              </div>
            </div>
            {paid && (
              <div className="flex h-[84px] w-[84px] rotate-[-12deg] flex-col items-center justify-center rounded-full border-[3px] border-rose-600 text-rose-600">
                <div className="text-[15px] font-black">납부완료</div>
                <div className="text-[10px] font-bold tabular-nums">{paidAt ? dotDate(paidAt) : ''}</div>
              </div>
            )}
          </footer>
        </article>
        <p className="mt-4 text-center text-xs text-stone-400 print:hidden">"이미지"를 누르면 카카오톡 등으로 바로 보낼 수 있습니다 (PC에서는 파일로 저장).</p>
      </div>
    </div>
  );
}

/** 명세서 위 편집 칸 (인쇄·이미지에는 안 들어감): 선생님 한마디(이 학생) + 추가 안내(모든 학생 공통) */
function NotesPanel({
  ids,
  month,
  teacherNote,
  onTeacherNoteChange,
}: {
  ids: string[];
  month: string;
  teacherNote: string;
  onTeacherNoteChange: (value: string) => void;
}) {
  const { settings, updateSettings, mutateMany } = useStore();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(teacherNote);
  const savedFoot = footNotesText(settings).trim();
  const [foot, setFoot] = useState(savedFoot);
  const [saving, setSaving] = useState(false);
  const dirty = note.trim() !== teacherNote.trim() || foot.trim() !== savedFoot;

  // 열 때마다 저장된 내용으로 다시 채움 (다른 기기에서 바꾼 내용 반영)
  const toggle = () => {
    if (!open) {
      setNote(teacherNote);
      setFoot(savedFoot);
    } else {
      onTeacherNoteChange(teacherNote);
    }
    setOpen((o) => !o);
  };

  const save = async () => {
    setSaving(true);
    try {
      if (note.trim() !== teacherNote.trim()) {
        const value = note.trim();
        // 한마디는 대표 과목(첫 번째)에만 저장, 나머지 과목은 비움 → 한 번만 표시
        await mutateMany(ids, (s) => {
          const rec = s.months?.[month] || {};
          const next = s.id === ids[0] ? value : '';
          if ((rec.teacherNote || '') === next) return null;
          const { teacherNote: _old, ...rest } = rec;
          return { months: { ...(s.months || {}), [month]: next ? { ...rest, teacherNote: next } : rest } };
        });
      }
      onTeacherNoteChange(note.trim());
      if (foot.trim() !== savedFoot) await updateSettings({ footNotes: foot.trim() });
      toast.success('저장했습니다');
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filled = [teacherNote && '한마디', footNoteLines(settings).length > 0 && '안내'].filter(Boolean).join(' · ');
  return (
    <div className="mb-4 rounded-xl border border-stone-300/70 bg-white shadow-sm print:hidden">
      <button onClick={toggle} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <MessageSquareText className="h-4 w-4 text-amber-600" />
        <span className="text-sm font-extrabold text-stone-800">선생님 한마디 · 추가 안내</span>
        <span className="text-xs text-stone-400">{filled ? `${filled} 들어감` : '비어 있음'}</span>
        <span className="flex-1" />
        <ChevronDown className={cx('h-4 w-4 text-stone-400 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-stone-100 px-4 pt-3 pb-4">
          <label className="block">
            <div className="mb-1 text-xs font-bold text-stone-500">선생님 한마디 <span className="font-normal text-stone-400">· 이 학생, {monthName(month)}만</span></div>
            <textarea
              value={note}
              onChange={(e) => {
                const value = e.target.value.slice(0, 300);
                setNote(value);
                onTeacherNoteChange(value);
              }}
              rows={3}
              placeholder="예) 이번 달 분수 계산이 많이 좋아졌어요. 다음 달은 서술형 문제를 집중적으로 연습할 예정입니다."
              className="w-full resize-none rounded-lg border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-400"
            />
          </label>
          <div>
            <label className="block">
              <div className="mb-1 text-xs font-bold text-stone-500">
                추가 안내 <span className="font-normal text-stone-400">· 모든 학생 명세서에 공통 · 한 줄에 하나씩, 명세서 맨 아래 작은 글씨로</span>
              </div>
              <textarea
                value={foot}
                onChange={(e) => setFoot(e.target.value.slice(0, 1000))}
                rows={5}
                placeholder="예) 수업료는 매월 10일까지 부탁드립니다."
                className="w-full resize-y rounded-lg border border-stone-200 px-3 py-2 text-sm leading-relaxed outline-none focus:border-amber-400"
              />
            </label>
            <div className="mt-1 flex items-start justify-between gap-3 text-[11px] leading-relaxed text-stone-400">
              <span>"○/○ 이후 수업은 예정 기준…" 줄은 말일 전에 보낼 때 날짜에 맞춰 자동으로 맨 위에 들어갑니다.</span>
              {foot.trim() !== DEFAULT_FOOT_NOTES && (
                <button type="button" onClick={() => setFoot(DEFAULT_FOOT_NOTES)} className="shrink-0 font-bold text-stone-500 underline">
                  기본 문구로
                </button>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setNote(teacherNote);
                setFoot(savedFoot);
                onTeacherNoteChange(teacherNote);
                setOpen(false);
              }}
              className="h-9 rounded-lg px-3 text-sm font-bold text-stone-500"
            >
              닫기
            </button>
            <button onClick={save} disabled={!dirty || saving} className="h-9 rounded-lg bg-stone-900 px-4 text-sm font-bold text-white disabled:opacity-40">
              {saving ? '저장 중…' : '저장'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ label, value, strong, mono }: { label: string; value: string; strong?: boolean; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold text-stone-400">{label}</dt>
      <dd className={cx('mt-0.5 break-keep', strong ? 'text-base font-black text-stone-900' : 'font-semibold text-stone-800', mono && 'tabular-nums tracking-tight')}>{value}</dd>
    </div>
  );
}

const KIND_LABEL = { lesson: '정규', absent: '결석', cancel: '휴강', partial: '일부 결석', makeup: '보충' } as const;
const LATE_LABEL = { absent: '결석', cancel: '휴강', makeup: '보충' } as const;

function MemberSection({ m }: { m: StudentMonth }) {
  const groups = weekdayGroups(m);
  const changes = changeRows(m);
  const hasPlanned = groups.some((g) => g.dates.some((d) => d.planned));
  return (
    <section className="mt-6 break-inside-avoid-page print:mt-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-black text-stone-900">{m.student.subject}</h2>
        <div className="text-xs font-semibold text-stone-500 tabular-nums">시간당 {num(m.rate)}원</div>
      </div>

      {/* 정규 수업: 요일별 한 줄 */}
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="border-y border-stone-200 text-[11px] font-bold text-stone-400">
            <th className="py-1.5 text-left font-bold">요일</th>
            <th className="py-1.5 text-left font-bold">수업 날짜 ({monthName(m.monthKey)})</th>
            <th className="py-1.5 text-right font-bold">수업 시간</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key} className="border-b border-stone-100 align-top">
              <td className="w-10 py-1.5 font-bold whitespace-nowrap text-stone-800">{g.weekday}</td>
              <td className="py-1.5 pr-3 tabular-nums">
                {g.dates.map((d, i) => (
                  <span key={d.date}>
                    {i > 0 && <span className="text-stone-300">, </span>}
                    <span
                      className={cx(
                        'font-semibold',
                        d.status === 'lesson' && (d.planned ? 'text-stone-400' : 'text-stone-800'),
                        (d.status === 'absent' || d.status === 'cancel') && 'text-rose-500 line-through',
                        d.status === 'partial' && 'text-rose-500',
                      )}
                    >
                      {d.day}
                    </span>
                  </span>
                ))}
              </td>
              <td className="py-1.5 text-right whitespace-nowrap tabular-nums">
                <span className="text-xs text-stone-500">
                  {duration(g.perLesson)} × {g.count}회 ={' '}
                </span>
                <b className="text-stone-800">{duration(g.minutes)}</b>
              </td>
            </tr>
          ))}
          {groups.length === 0 && (
            <tr>
              <td colSpan={3} className="py-3 text-center text-xs text-stone-400">
                이 달 정규 수업이 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {hasPlanned && <div className="mt-1 text-[11px] text-stone-400">회색 날짜는 예정 수업 · 빨간 줄은 결석·휴강</div>}

      {/* 변동: 결석·휴강·보충만 */}
      {changes.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[13px]">
          {changes.map((r, i) => (
            <li key={`${r.date}-${r.kind}-${i}`} className="flex items-baseline gap-2">
              <span className="font-semibold whitespace-nowrap tabular-nums text-stone-700">{shortDate(r.date)}</span>
              <span
                className={cx(
                  'rounded px-1.5 text-[11px] font-bold',
                  r.kind === 'makeup' ? 'bg-sky-50 text-sky-700' : r.kind === 'cancel' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-600',
                )}
              >
                {KIND_LABEL[r.kind]}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-stone-500">{[r.planned ? '예정' : '', r.memo].filter(Boolean).join(' · ')}</span>
              <span className={cx('font-bold whitespace-nowrap tabular-nums', r.kind === 'makeup' ? 'text-sky-700' : 'text-rose-600')}>
                {r.kind === 'makeup' ? `+${duration(r.minutes)}` : `−${duration((r.scheduled || 0) - r.minutes)}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* 계산 */}
      <div className="mt-3 ml-auto max-w-[360px] space-y-1 text-sm">
        <Row label={`정규 수업 ${m.sessions.length}회`} value={duration(m.scheduledMinutes)} />
        {m.absentMinutes > 0 && <Row label="결석 차감" value={`−${duration(m.absentMinutes)}`} />}
        {m.cancelMinutes > 0 && <Row label="휴강 차감" value={`−${duration(m.cancelMinutes)}`} />}
        {m.makeupMinutes > 0 && <Row label={`보충 ${m.makeups.length}회`} value={`+${duration(m.makeupMinutes)}`} />}
        <div className="border-t border-stone-200 pt-1">
          <Row label="청구 시간" value={duration(m.billableMinutes)} strong />
        </div>
        {displayPriceLines(m).map((l, i) => (
          <Row
            key={l.makeup ? l.makeup.id : `regular-${i}`}
            label={
              l.makeup
                ? `보충 ${shortDate(l.makeup.date)} ${duration(l.minutes)} × ${num(l.rate)}원`
                : `${duration(l.minutes)} × ${num(l.rate)}원`
            }
            value={won(l.shown)}
          />
        ))}
        {m.roundingDiff !== 0 && <Row label="단수 정리" value={signedWon(m.roundingDiff)} />}
        {m.adjustments.map((a) => (
          <Row key={a.id} label={a.label} value={signedWon(a.amount)} />
        ))}
        {m.carryIn !== 0 && m.carryFrom && (
          <Row
            label={`${monthName(m.carryFrom.monthKey)} 정산 차액${m.carryFrom.events.length ? ` (${m.carryFrom.events.map((e) => shortDate(e.date)).join(', ')})` : ''}`}
            value={signedWon(m.carryIn)}
          />
        )}
        {m.changedAfterIssue !== 0 && (
          <Row
            label={`발행 금액 유지 (차액 ${signedWon(m.changedAfterIssue)}은 ${monthName(shiftMonth(m.monthKey, 1))}에 정산)`}
            value={signedWon(-m.changedAfterIssue)}
          />
        )}
        <div className="border-t-2 border-stone-900 pt-1.5">
          <Row label={`${m.student.subject} 소계`} value={won(m.due)} strong />
        </div>
      </div>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className={cx(strong ? 'font-extrabold text-stone-900' : 'text-stone-500')}>{label}</span>
      <span className={cx('tabular-nums', strong ? 'font-black text-stone-900' : 'font-bold text-stone-800')}>{value}</span>
    </div>
  );
}
