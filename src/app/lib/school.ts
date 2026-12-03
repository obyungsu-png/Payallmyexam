import type { SchoolType, Student } from '../types';

export const SCHOOL_LABEL: Record<SchoolType, string> = {
  korean: '한국학교',
  international: '국제학교',
};

export const KOREAN_GRADES = [
  '초1', '초2', '초3', '초4', '초5', '초6',
  '중1', '중2', '중3',
  '고1', '고2', '고3',
];

export const INTERNATIONAL_GRADES = [
  'K', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6',
  'G7', 'G8', 'G9', 'G10', 'G11', 'G12',
];

export function gradesFor(type: SchoolType | undefined): string[] {
  return type === 'international' ? INTERNATIONAL_GRADES : KOREAN_GRADES;
}

/** 정렬 순서: 한국학교 → 국제학교 → 미지정 */
export function schoolOrder(type: SchoolType | undefined | null): number {
  return type === 'korean' ? 0 : type === 'international' ? 1 : 2;
}

/** 학년 정렬 순서 (낮은 학년 먼저, 미지정은 맨 뒤) */
export function gradeOrder(grade: string | undefined): number {
  if (!grade) return 999;
  const k = KOREAN_GRADES.indexOf(grade);
  if (k >= 0) return k;
  const i = INTERNATIONAL_GRADES.indexOf(grade);
  if (i >= 0) return 100 + i;
  return 500;
}

export function gradeLabel(grade: string | undefined): string {
  if (!grade) return '학년 미지정';
  return grade;
}

/** 학생 한 명을 소개하는 짧은 문구: '중3 · 한국학교' */
export function studentTagline(s: Student): string {
  const parts: string[] = [];
  if (s.grade) parts.push(s.grade);
  if (s.schoolName) parts.push(s.schoolName);
  else if (s.schoolType) parts.push(SCHOOL_LABEL[s.schoolType]);
  return parts.join(' · ');
}

/**
 * 이전 버전의 반 이름(예: '중3남', '고2', '화성8', '요화11')에서
 * 학교 구분과 학년을 추정합니다. 확실하지 않으면 undefined로 남깁니다.
 */
export function inferFromClassName(className: string | undefined): {
  schoolType?: SchoolType;
  schoolName?: string;
  grade?: string;
} {
  const c = (className || '').trim();
  if (!c) return {};
  const kr = c.match(/^(초|중|고)\s*([1-6])/);
  if (kr) {
    const grade = `${kr[1]}${kr[2]}`;
    if (KOREAN_GRADES.includes(grade)) return { schoolType: 'korean', grade };
  }
  const intl = c.match(/^([^\d\s]+?)\s*(\d{1,2})$/);
  if (intl) {
    const n = Number(intl[2]);
    return {
      schoolType: 'international',
      schoolName: intl[1],
      grade: n >= 1 && n <= 12 ? `G${n}` : undefined,
    };
  }
  if (/^[^\d\s]+$/.test(c) && !/^(초|중|고)/.test(c)) {
    return { schoolType: 'international', schoolName: c };
  }
  return {};
}
