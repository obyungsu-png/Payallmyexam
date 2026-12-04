import type { SchoolType } from '../types';
import type { Rounding } from './tuition';

export interface AppSettings {
  academyName: string;
  teacherName: string;
  academyPhone: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  /** 시간당 기본 단가 (원) — 새 학생 등록 시 자동 입력 */
  defaultRates: Record<SchoolType, number>;
  rounding: Rounding;
  /** 수업료 발송일: 말일에서 며칠 전 */
  sendOffsetDays: number;
  /** (예전) 명세서 하단 안내 문구 — 이제 footNotes 기본값을 만들 때만 씀 */
  receiptNote: string;
  /** (예전) 추가 안내 한 줄 — 이제 footNotes 기본값을 만들 때만 씀 */
  notice: string;
  /** 추가 안내: 명세서 맨 아래 작은 글씨 안내, 한 줄에 하나씩 (모든 학생 공통). 없으면 기본 문구 */
  footNotes?: string;
  /** 위챗 收款码 이미지 (data URL, 작게 줄여 저장) */
  payQr: string;
  /** 명세서에 收款码 넣기 */
  showPayQr: boolean;
  /** 안내문에 명세서 링크 넣기 (링크를 받은 사람은 앱의 다른 화면도 열 수 있음) */
  shareLink: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  academyName: '세계로 학원',
  teacherName: '',
  academyPhone: '',
  bankName: '',
  bankAccount: '',
  bankHolder: '',
  defaultRates: { korean: 100000, international: 170000 },
  rounding: 1,
  sendOffsetDays: 2,
  receiptNote: '수업료는 실제 수업 시간 기준으로 계산되며, 결석·보충 수업은 해당 날짜에 맞춰 반영됩니다.',
  notice: '',
  payQr: '',
  showPayQr: true,
  shareLink: false,
};

export const FORMULA_NOTE = '수업료 = 청구 시간 × 시간당 단가. 결석·휴강은 해당 수업 시간만큼 차감하고, 보충 수업은 시간만큼 더합니다.';

/** 처음 상태의 추가 안내 문구 */
export const DEFAULT_FOOT_NOTES = [FORMULA_NOTE, DEFAULT_SETTINGS.receiptNote].join('\n');

/** 추가 안내 글 (한 줄에 하나). 아직 한 번도 고치지 않았으면 예전 추가 안내 + 기본 문구 */
export function footNotesText(s: AppSettings): string {
  if (typeof s.footNotes === 'string') return s.footNotes;
  return [s.notice?.trim(), FORMULA_NOTE, s.receiptNote?.trim()].filter(Boolean).join('\n');
}

/** 명세서에 넣을 추가 안내 줄들 (빈 줄 빼고, 앞에 직접 쓴 "·"는 지움) */
export function footNoteLines(s: AppSettings): string[] {
  return footNotesText(s)
    .split('\n')
    .map((l) => l.trim().replace(/^[·•\-]\s*/, ''))
    .filter(Boolean);
}

const KEY = 'pay_settings_v1';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      defaultRates: { ...DEFAULT_SETTINGS.defaultRates, ...(parsed.defaultRates || {}) },
      // 비어 있으면 기본 학원 이름
      academyName: parsed.academyName || DEFAULT_SETTINGS.academyName,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: AppSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}
