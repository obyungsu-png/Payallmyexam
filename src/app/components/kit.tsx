import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { monthLabel, shiftMonth } from '../lib/dates';
import { duration, parseAmount } from '../lib/format';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

// ------------------------------------------------------------
// 시트: 모바일에서는 아래에서 올라오고, PC에서는 오른쪽 패널
// ------------------------------------------------------------
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cx(
            'fixed z-50 flex flex-col bg-white shadow-2xl outline-none',
            'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-3xl',
            'data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom',
            'md:inset-y-0 md:right-0 md:left-auto md:bottom-auto md:max-h-none md:h-full md:rounded-none md:rounded-l-3xl',
            'md:data-[state=open]:slide-in-from-right md:data-[state=closed]:slide-out-to-right',
            wide ? 'md:w-[560px]' : 'md:w-[460px]',
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-stone-200 md:hidden" />
          <div className="flex items-start gap-3 px-5 pt-3 pb-3 md:pt-6">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-bold text-stone-900">{title}</Dialog.Title>
              {description && <div className="mt-0.5 text-sm text-stone-500">{description}</div>}
            </div>
            <Dialog.Close className="-mr-1 rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="닫기">
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
          {footer && (
            <div className="border-t border-stone-100 bg-white px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ------------------------------------------------------------
// 세그먼트 버튼 (2~4개 선택지)
// ------------------------------------------------------------
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  full,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  size?: 'sm' | 'md';
  full?: boolean;
}) {
  return (
    <div className={cx('inline-flex rounded-xl bg-stone-100 p-1', full && 'flex w-full')} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-lg font-semibold transition-all whitespace-nowrap',
            full && 'flex-1',
            size === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2 text-sm',
            value === o.value ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------
// 칩
// ------------------------------------------------------------
export function Chip({
  active,
  onClick,
  children,
  tone = 'default',
  className,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  tone?: 'default' | 'red' | 'blue';
  className?: string;
}) {
  const activeTone =
    tone === 'red'
      ? 'border-rose-500 bg-rose-500 text-white'
      : tone === 'blue'
        ? 'border-sky-600 bg-sky-600 text-white'
        : 'border-stone-900 bg-stone-900 text-white';
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap',
        active ? activeTone : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400',
        className,
      )}
    >
      {children}
    </button>
  );
}

// ------------------------------------------------------------
// 월 이동
// ------------------------------------------------------------
export function MonthNav({ month, onChange, right }: { month: string; onChange: (m: string) => void; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        className="rounded-full p-2 text-stone-500 hover:bg-stone-100"
        aria-label="이전 달"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div className="min-w-[110px] text-center text-base font-bold text-stone-900 tabular-nums">{monthLabel(month)}</div>
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        className="rounded-full p-2 text-stone-500 hover:bg-stone-100"
        aria-label="다음 달"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
      {right}
    </div>
  );
}

// ------------------------------------------------------------
// 수업 시간 선택 (칩 + 10분 단위 조절)
// ------------------------------------------------------------
const PRESETS = [30, 60, 80, 90, 120, 150, 180];

export function DurationPicker({
  value,
  onChange,
  presets = PRESETS,
  max,
}: {
  value: number;
  onChange: (m: number) => void;
  presets?: number[];
  max?: number;
}) {
  const clamp = (m: number) => Math.max(10, max ? Math.min(max, m) : m);
  const list = max ? presets.filter((p) => p <= max) : presets;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 10))}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 text-stone-600 active:bg-stone-100"
          aria-label="10분 줄이기"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="flex-1 text-center text-lg font-bold text-stone-900 tabular-nums">{duration(value)}</div>
        <button
          type="button"
          onClick={() => onChange(clamp(value + 10))}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 text-stone-600 active:bg-stone-100"
          aria-label="10분 늘리기"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={cx(
              'rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold',
              value === p ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 text-stone-600',
            )}
          >
            {duration(p)}
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 금액 입력 (콤마 자동, 숫자 키패드)
// ------------------------------------------------------------
export function AmountInput({
  value,
  onChange,
  allowNegative,
  placeholder,
  className,
  autoFocus,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  allowNegative?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const fmt = (v: number | null) => (v === null ? '' : v.toLocaleString('ko-KR'));
  const [text, setText] = useState(fmt(value));
  useEffect(() => {
    const parsed = parseAmount(text);
    if (parsed !== value) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={cx('relative', className)}>
      <input
        inputMode={allowNegative ? 'text' : 'numeric'}
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value.replace(allowNegative ? /[^\d-]/g : /[^\d]/g, '');
          const neg = allowNegative && raw.startsWith('-');
          const digits = raw.replace(/-/g, '');
          const n = digits ? Number(digits) * (neg ? -1 : 1) : null;
          setText(digits ? `${neg ? '-' : ''}${Number(digits).toLocaleString('ko-KR')}` : neg ? '-' : '');
          onChange(n);
        }}
        className="h-12 w-full rounded-xl border border-stone-200 bg-white pr-9 pl-3.5 text-right text-base font-semibold tabular-nums text-stone-900 outline-none focus:border-stone-900"
      />
      <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-stone-400">원</span>
    </div>
  );
}

// ------------------------------------------------------------
// 기타
// ------------------------------------------------------------
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[13px] font-semibold text-stone-600">{label}</div>
        {hint && <div className="text-xs text-stone-400">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export const inputClass =
  'h-12 w-full rounded-xl border border-stone-200 bg-white px-3.5 text-base text-stone-900 outline-none placeholder:text-stone-300 focus:border-stone-900';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-2xl border border-stone-200/70 bg-white', className)}>{children}</div>;
}

export function PageHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-stone-900 md:text-2xl">{title}</h1>
        {sub && <div className="mt-1 text-sm text-stone-500">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {icon && <div className="mb-3 text-stone-300">{icon}</div>}
      <div className="text-base font-bold text-stone-800">{title}</div>
      {children && <div className="mt-1.5 text-sm text-stone-500">{children}</div>}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  type = 'button',
  disabled,
  className,
  size = 'md',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'dark' | 'outline' | 'ghost' | 'danger';
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const v = {
    primary: 'bg-[#F5C518] text-stone-900 hover:bg-[#EDBB0A]',
    dark: 'bg-stone-900 text-white hover:bg-stone-800',
    outline: 'border border-stone-200 bg-white text-stone-800 hover:border-stone-400',
    ghost: 'text-stone-600 hover:bg-stone-100',
    danger: 'border border-rose-200 bg-white text-rose-600 hover:bg-rose-50',
  }[variant];
  const s = { sm: 'h-9 px-3 text-[13px]', md: 'h-11 px-4 text-sm', lg: 'h-13 px-5 text-base' }[size];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-colors disabled:opacity-40',
        v,
        s,
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SchoolBadge({ type }: { type?: 'korean' | 'international' }) {
  if (!type) return <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[11px] font-bold text-stone-500">미지정</span>;
  return type === 'korean' ? (
    <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-bold text-sky-700">한국</span>
  ) : (
    <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-bold text-violet-700">국제</span>
  );
}
