import { useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '../data/store';
import { monthLabel, toMonthKey } from '../lib/dates';
import { needsMigration } from '../lib/migration';
import { firstOpenMonth, hasStaleOpenRate, rateFor, rateHistoryFrom } from '../lib/tuition';
import { Button } from './kit';

/**
 * 단가를 "이번 달부터"로만 바꿔서, 아직 발송하지 않은 이전 달에
 * 예전 단가가 남아 있는 학생이 있으면 한 번에 맞추는 안내.
 */
export function StaleRateBanner() {
  const { students, mutateMany } = useStore();
  const [busy, setBusy] = useState(false);
  const thisMonth = toMonthKey(new Date());
  const stale = students.filter((s) => !needsMigration(s) && hasStaleOpenRate(s, thisMonth));
  if (stale.length === 0) return null;

  const fix = async () => {
    if (
      !window.confirm(
        `학생 ${stale.length}명의 이전 달 단가를 지금(${monthLabel(thisMonth)}) 단가로 맞출까요?\n이미 발송하거나 입금받은 달은 그대로 둡니다.`,
      )
    )
      return;
    setBusy(true);
    const ok = await mutateMany(
      stale.map((s) => s.id),
      (s) => {
        if (!hasStaleOpenRate(s, thisMonth)) return null;
        const rate = rateFor(s, thisMonth);
        const next = rateHistoryFrom(s, firstOpenMonth(s), rate, thisMonth);
        return { rateHistory: next, hourlyRate: rate };
      },
    );
    setBusy(false);
    if (ok) toast.success(`${stale.length}명 이전 달 단가를 맞췄습니다`);
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span className="flex-1">
        <b>{stale.length}명</b>은 발송 안 한 이전 달에 예전 단가가 남아 있습니다.
        <span className="block text-xs text-amber-800/80">지금 단가로 맞추면 지난달 정산도 새 단가로 계산됩니다.</span>
      </span>
      <Button size="sm" variant="dark" onClick={fix} disabled={busy}>
        {busy ? '맞추는 중...' : '지금 단가로 맞추기'}
      </Button>
    </div>
  );
}
