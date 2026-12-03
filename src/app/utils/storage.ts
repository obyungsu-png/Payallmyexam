import type { AttendanceRecord, DayKey, PerformanceItem, Student, WeeklySchedule } from '../types';
import { projectId, publicAnonKey } from '/utils/supabase/info';

// 기존에 배포된 Supabase Edge Function API를 그대로 사용합니다.
// (서버 재배포 없이 동작하도록, 새 정보는 모두 학생 객체 안에 저장)
const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-a8a911aa`;

// undefined 값도 서버에서 지워지도록 null로 보냄 (JSON은 undefined 필드를 빼버림)
const toJson = (data: unknown) => JSON.stringify(data, (_k, v) => (v === undefined ? null : v));

async function apiCall<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
      ...options.headers,
    },
  });
  if (!response.ok) {
    const text = await response.text();
    let message = text || `HTTP ${response.status}`;
    try {
      message = JSON.parse(text).error || message;
    } catch {
      /* not json */
    }
    console.error(`API Error (${endpoint})`, response.status, message);
    throw new Error(message);
  }
  return response.json();
}

// ============ Students ============
export async function fetchStudents(): Promise<Student[]> {
  const data = await apiCall<{ students: Student[] }>('/students');
  return (data.students || []).filter((s) => s && typeof s.id === 'string');
}

export async function createStudent(data: Omit<Student, 'id' | 'createdAt'>): Promise<Student> {
  const res = await apiCall<{ student: Student }>('/students', {
    method: 'POST',
    body: toJson(data),
  });
  return res.student;
}

/** 서버는 최상위 필드 단위로 병합합니다: { ...기존, ...patch } */
export async function patchStudent(id: string, patch: Partial<Student>): Promise<Student> {
  const res = await apiCall<{ student: Student }>(`/students/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toJson(patch),
  });
  return res.student;
}

export async function removeStudent(id: string): Promise<void> {
  await apiCall(`/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ============ 이전 버전 데이터 (전환용 읽기 + 호환용 쓰기) ============
export async function fetchLegacySchedules(): Promise<WeeklySchedule> {
  const data = await apiCall<{ schedules: WeeklySchedule }>('/schedules');
  const out: WeeklySchedule = {};
  Object.entries(data.schedules || {}).forEach(([id, v]) => {
    if (id.startsWith('student:')) out[id] = v;
  });
  return out;
}

export async function fetchLegacyAttendance(): Promise<AttendanceRecord[]> {
  const data = await apiCall<{ attendance: AttendanceRecord[] }>('/attendance');
  return data.attendance || [];
}

/** 이전 화면/버전과의 호환을 위해 요일 on/off만 기존 스케줄 API에도 기록 */
export async function putLegacySchedule(studentId: string, days: Record<DayKey, boolean>): Promise<void> {
  await apiCall(`/schedules/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify({ schedule: days }),
  });
}

// ============ 공용 설정 (모든 기기에서 같은 설정을 쓰도록 서버에 저장) ============
// 기존 스케줄 API는 키별로 임의의 JSON을 저장할 수 있어, 예약된 키 하나를 설정 저장소로 씁니다.
const SETTINGS_DOC_ID = '__app_settings__';

export async function fetchSharedSettings<T>(): Promise<T | null> {
  const data = await apiCall<{ schedules: Record<string, unknown> }>('/schedules');
  const doc = data.schedules?.[SETTINGS_DOC_ID];
  return doc && typeof doc === 'object' ? (doc as T) : null;
}

export async function saveSharedSettings<T>(settings: T): Promise<void> {
  await apiCall(`/schedules/${SETTINGS_DOC_ID}`, {
    method: 'PUT',
    body: JSON.stringify({ schedule: settings }),
  });
}

// ============ 수행평가 / 학교 일정 (이 기기에만 저장) ============
const PERFORMANCE_EVENTS_KEY = 'academy_performance_events';

export const getPerformanceEvents = async (): Promise<PerformanceItem[]> => {
  try {
    const raw = localStorage.getItem(PERFORMANCE_EVENTS_KEY);
    const parsed: PerformanceItem[] = raw ? JSON.parse(raw) : [];
    return parsed.sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    console.error('Error fetching performance events:', error);
    return [];
  }
};

export const savePerformanceEvents = async (events: PerformanceItem[]): Promise<void> => {
  localStorage.setItem(PERFORMANCE_EVENTS_KEY, JSON.stringify(events));
};

export const addPerformanceEvent = async (
  data: Omit<PerformanceItem, 'id' | 'createdAt'>,
): Promise<PerformanceItem> => {
  const current = await getPerformanceEvents();
  const newEvent: PerformanceItem = {
    ...data,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  await savePerformanceEvents([...current, newEvent]);
  return newEvent;
};

export const deletePerformanceEvent = async (id: string): Promise<void> => {
  const current = await getPerformanceEvents();
  await savePerformanceEvents(current.filter((event) => event.id !== id));
};

export const getStudents = fetchStudents;
