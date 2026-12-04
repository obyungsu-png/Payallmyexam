// ============================================================
// 공통 타입
// 금액은 모두 "원" 단위 정수, 시간은 모두 "분" 단위 정수로 저장합니다.
// (소수점 시간 계산에서 생기는 오차를 막기 위해)
// ============================================================

export type DayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type SchoolType = 'korean' | 'international';

/** 요일별 정규 수업 (분 단위 수업 시간 + 선택적 시작 시각) */
export interface Lesson {
  minutes: number;
  start?: string; // 'HH:mm'
}

export type WeeklyLessons = Partial<Record<DayKey, Lesson>>;

/** 특정 날짜부터 적용되는 주간 시간표 */
export interface ScheduleVersion {
  from: string; // 'yyyy-MM-dd'
  lessons: WeeklyLessons;
}

/** 특정 월부터 적용되는 시간당 단가 */
export interface RateVersion {
  from: string; // 'yyyy-MM'
  rate: number; // 원 / 시간
}

/**
 * 수업 변동 기록
 * - absent: 학생 결석 (차감)
 * - cancel: 휴강 (학원 사정·공휴일 등, 차감)
 * - makeup: 보충/추가 수업 (가산)
 */
export type LessonEventType = 'absent' | 'cancel' | 'makeup';

export interface LessonEvent {
  id: string;
  date: string; // 'yyyy-MM-dd'
  type: LessonEventType;
  /** 결석·휴강: true면 그날 수업 전체를 차감 (시간표가 바뀌어도 자동으로 맞춰짐) */
  full?: boolean;
  minutes: number;
  /** 보충만: 이 보충에만 적용할 시간당 단가. 없으면 학생의 평소 단가 */
  rate?: number;
  memo?: string;
  createdAt: string; // ISO
}

/** 청구 금액 조정 항목 (교재비 +, 할인 − 등) */
export interface Adjustment {
  id: string;
  label: string;
  amount: number; // 원 (음수 가능)
}

/** 발송 시점에 고정해 두는 금액 */
export interface IssuedSnapshot {
  issuedAt: string; // ISO
  minutes: number; // 청구 시간 (분)
  tuition: number; // 수업료 (조정 전)
  carryIn: number; // 전월 차액
  total: number; // 최종 청구액
}

/** 월별 청구 상태 */
export interface MonthRecord {
  adjustments?: Adjustment[];
  issued?: IssuedSnapshot;
  paidAt?: string; // 'yyyy-MM-dd'
  paidAmount?: number;
  payMethod?: 'transfer' | 'card' | 'cash';
  /** 명세서에 넣는 선생님 한마디 (이 학생·이 달) */
  teacherNote?: string;
}

export interface Student {
  id: string;
  name: string; // 저장용 이름 (동명이인/다과목 구분용 접미사 포함 가능)
  displayName: string; // 화면 표시용 이름
  phoneNumber: string;
  subject: string;
  className?: string; // 반 (예: 중3남)
  createdAt: string;

  // ---- 시간제 정산 정보 ----
  schoolType?: SchoolType;
  schoolName?: string;
  grade?: string; // 예: '중3', 'G8'
  hourlyRate?: number; // 현재 시간당 단가 (원)
  rateHistory?: RateVersion[];
  customRate?: boolean; // 기본 단가와 다른 예외 학생
  lessons?: WeeklyLessons; // 현재 시간표
  schedules?: ScheduleVersion[]; // 시간표 변경 이력
  startDate?: string; // 수업 시작일
  endDate?: string; // 수업 종료일
  events?: LessonEvent[];
  months?: Record<string, MonthRecord>; // key: 'yyyy-MM'
  parentName?: string;
  memo?: string;

  // ---- 이전 버전 데이터 (회당 금액, 천원 단위) ----
  pricePerClass: number;
  dayRates?: Partial<Record<DayKey, number>>;
  isFreeSchedule?: boolean;
}

// ---- 이전 버전 API 타입 ----
export interface WeeklySchedule {
  [studentId: string]: Record<DayKey, boolean>;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  date: string;
  status: 'present' | 'absent';
}

export interface PerformanceItem {
  id: string;
  date: string; // yyyy-MM-dd
  type: 'assessment' | 'school-event';
  title: string;
  note?: string;
  className?: string;
  createdAt: string;
}

export interface PaymentStatus {
  studentId: string;
  year: number;
  month: number;
  isPaid: boolean;
}

export interface Class {
  id: string;
  name: string;
  color: string;
}
