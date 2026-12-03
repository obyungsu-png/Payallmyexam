/** 1234567 -> '1,234,567원' */
export function won(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  return `${sign}${Math.abs(Math.round(amount)).toLocaleString('ko-KR')}원`;
}

/** 부호 포함: '+150,000원' / '−150,000원' */
export function signedWon(amount: number): string {
  if (amount === 0) return '0원';
  const sign = amount > 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(amount)).toLocaleString('ko-KR')}원`;
}

/** 숫자만: '1,234,567' */
export function num(amount: number): string {
  return Math.round(amount).toLocaleString('ko-KR');
}

/** 90 -> '1시간 30분', 60 -> '1시간', 30 -> '30분' */
export function duration(minutes: number): string {
  const sign = minutes < 0 ? '−' : '';
  const m = Math.abs(Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${sign}${r}분`;
  if (r === 0) return `${sign}${h}시간`;
  return `${sign}${h}시간 ${r}분`;
}

/** 90 -> '1.5h', 80 -> '1h20' (좁은 공간용) */
export function durationShort(minutes: number): string {
  const m = Math.abs(Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (r === 0) return `${h}h`;
  if (r === 30) return `${h}.5h`;
  if (h === 0) return `${r}분`;
  return `${h}h${r}`;
}

/** '1.5', '1시간 30분', '90분', '1:30', '2' 등을 분으로. 실패 시 null */
export function parseDuration(text: string): number | null {
  const t = text.replace(/\s+/g, '').replace(/시간반/, '시간30분');
  if (!t) return null;
  let m = t.match(/^(\d+(?:\.\d+)?)(?:h|시간)?$/i);
  if (m) {
    const v = Math.round(Number(m[1]) * 60);
    return v > 0 ? v : null;
  }
  m = t.match(/^(\d+)(?:분|m|min)$/i);
  if (m) return Number(m[1]) > 0 ? Number(m[1]) : null;
  m = t.match(/^(\d+)(?:h|시간)(\d+)(?:분|m)?$/i);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+):(\d{1,2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

/** 입력창용: '1,500,000' 같은 문자열을 숫자로 */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[,\s원]/g, '');
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}

export function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
