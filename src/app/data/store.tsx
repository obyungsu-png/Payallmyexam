import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { LessonEvent, MonthRecord, Student } from '../types';
import {
  createStudent,
  fetchSharedSettings,
  fetchStudents,
  patchStudent,
  removeStudent,
  saveSharedSettings,
} from '../utils/storage';
import { AppSettings, DEFAULT_SETTINGS, loadSettings, saveSettings } from '../lib/settings';
import type { CalcOptions } from '../lib/tuition';

type Patch = Partial<Student>;
/** 서버의 최신 학생 데이터를 받아 바꿀 필드만 돌려주는 함수 (바꿀 게 없으면 null) */
type PatchFn = (current: Student) => Patch | null;

interface Store {
  students: Student[];
  loading: boolean;
  loadError: string | null;
  saving: boolean;
  settings: AppSettings;
  calc: CalcOptions;
  reload: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  addStudent: (data: Omit<Student, 'id' | 'createdAt' | 'name'> & { name?: string }) => Promise<Student>;
  mutate: (id: string, fn: PatchFn) => Promise<boolean>;
  mutateMany: (ids: string[], fn: PatchFn) => Promise<boolean>;
  deleteStudent: (id: string) => Promise<void>;
  addEvent: (studentId: string, event: LessonEvent) => Promise<boolean>;
  removeEvent: (studentId: string, eventId: string) => Promise<boolean>;
  updateEvent: (studentId: string, event: LessonEvent) => Promise<boolean>;
  updateMonth: (
    studentId: string,
    monthKey: string,
    fn: (rec: MonthRecord, s: Student) => MonthRecord,
  ) => Promise<boolean>;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreProvider missing');
  return ctx;
}

interface Pending {
  token: number;
  ids: string[];
  fn: PatchFn;
}

/**
 * 데이터 저장 원칙
 * 1) 누르면 화면에 즉시 반영 (낙관적 업데이트)
 * 2) 저장은 한 번에 하나씩 순서대로: 서버 최신본을 받아 → 변경 적용 → 저장
 *    (다른 기기에서 입력한 기록이 덮어써지지 않도록)
 * 3) 실패하면 화면을 원래대로 되돌리고 알림
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [settings, setSettingsState] = useState<AppSettings>(() => loadSettings());
  const settingsRef = useRef(settings);

  const serverRef = useRef<Student[]>([]);
  const pendingRef = useRef<Pending[]>([]);
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const tokenRef = useRef(0);
  /** 마지막으로 서버와 맞춘 시각 — 연속 입력 때는 다시 받지 않고 바로 저장 */
  const syncedAtRef = useRef(0);

  const recompute = useCallback(() => {
    let list = serverRef.current;
    for (const p of pendingRef.current) {
      list = list.map((s) => {
        if (!p.ids.includes(s.id)) return s;
        const patch = p.fn(s);
        return patch ? { ...s, ...patch } : s;
      });
    }
    setStudents(list);
    setSaving(pendingRef.current.length > 0);
  }, []);

  const reload = useCallback(async () => {
    try {
      const list = await fetchStudents();
      serverRef.current = list;
      syncedAtRef.current = Date.now();
      recompute();
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [recompute]);

  useEffect(() => {
    reload();
    fetchSharedSettings<Partial<AppSettings>>()
      .then((remote) => {
        if (!remote) return;
        const merged: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...settingsRef.current,
          ...remote,
          defaultRates: {
            ...DEFAULT_SETTINGS.defaultRates,
            ...settingsRef.current.defaultRates,
            ...(remote.defaultRates || {}),
          },
        };
        // 비어 있으면 기본 학원 이름
        if (!merged.academyName) merged.academyName = DEFAULT_SETTINGS.academyName;
        settingsRef.current = merged;
        saveSettings(merged);
        setSettingsState(merged);
      })
      .catch(() => {
        /* 오프라인이면 이 기기에 저장된 설정 사용 */
      });
  }, [reload]);

  // 다른 기기(PC ↔ 휴대폰)에서 입력한 내용 반영
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && pendingRef.current.length === 0) reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    saveSettings(next);
    setSettingsState(next);
    try {
      await saveSharedSettings(next);
    } catch {
      toast.error('설정을 서버에 저장하지 못했습니다. 이 기기에는 저장되었습니다.');
    }
  }, []);

  const mutateMany = useCallback(
    async (ids: string[], fn: PatchFn): Promise<boolean> => {
      if (ids.length === 0) return true;
      const token = ++tokenRef.current;
      pendingRef.current = [...pendingRef.current, { token, ids, fn }];
      recompute();

      const writeAll = async () => {
        for (const id of ids) {
          const server = serverRef.current.find((s) => s.id === id);
          if (!server) continue; // 다른 기기에서 삭제됨
          const patch = fn(server);
          if (!patch) continue;
          const saved = await patchStudent(id, patch);
          const merged = saved && saved.id ? saved : { ...server, ...patch };
          serverRef.current = serverRef.current.map((s) => (s.id === id ? merged : s));
        }
      };
      const job = async () => {
        // 다른 기기에서 입력한 내용을 덮어쓰지 않도록 저장 직전에 최신본을 받음
        // (방금 저장에 성공한 직후의 연속 입력은 이미 최신이므로 생략)
        if (Date.now() - syncedAtRef.current > 1500) {
          serverRef.current = await fetchStudents();
        }
        try {
          await writeAll();
          syncedAtRef.current = Date.now();
        } catch (e) {
          syncedAtRef.current = 0; // 실패하면 다음 저장 때 반드시 최신본부터
          throw e;
        }
      };

      const run = chainRef.current.catch(() => undefined).then(job);
      chainRef.current = run;
      try {
        await run;
        return true;
      } catch (e) {
        console.error(e);
        toast.error('저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해주세요.');
        return false;
      } finally {
        pendingRef.current = pendingRef.current.filter((p) => p.token !== token);
        recompute();
      }
    },
    [recompute],
  );

  const mutate = useCallback((id: string, fn: PatchFn) => mutateMany([id], fn), [mutateMany]);

  const addStudent = useCallback(
    async (data: Omit<Student, 'id' | 'createdAt' | 'name'> & { name?: string }) => {
      // 같은 이름·과목이 이미 있으면 저장용 이름에 A, B… 접미사 (표시 이름은 그대로)
      const latest = await fetchStudents().catch(() => serverRef.current);
      const dup = latest.filter((s) => s.displayName === data.displayName && s.subject === data.subject);
      let name = data.displayName;
      if (dup.length > 0) {
        const used = new Set(dup.map((s) => s.name));
        for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
          if (!used.has(data.displayName + c)) {
            name = data.displayName + c;
            break;
          }
        }
      }
      const created = await createStudent({ ...data, name } as Omit<Student, 'id' | 'createdAt'>);
      serverRef.current = [...latest.filter((s) => s.id !== created.id), created];
      recompute();
      return created;
    },
    [recompute],
  );

  const deleteStudent = useCallback(
    async (id: string) => {
      await removeStudent(id);
      serverRef.current = serverRef.current.filter((s) => s.id !== id);
      recompute();
    },
    [recompute],
  );

  const addEvent = useCallback(
    (studentId: string, event: LessonEvent) =>
      mutate(studentId, (s) => {
        const events = s.events || [];
        if (events.some((e) => e.id === event.id)) return null;
        return { events: [...events, event] };
      }),
    [mutate],
  );

  const removeEvent = useCallback(
    (studentId: string, eventId: string) =>
      mutate(studentId, (s) => {
        const events = s.events || [];
        if (!events.some((e) => e.id === eventId)) return null;
        return { events: events.filter((e) => e.id !== eventId) };
      }),
    [mutate],
  );

  const updateEvent = useCallback(
    (studentId: string, event: LessonEvent) =>
      mutate(studentId, (s) => ({
        events: (s.events || []).map((e) => (e.id === event.id ? event : e)),
      })),
    [mutate],
  );

  const updateMonth = useCallback(
    (studentId: string, monthKey: string, fn: (rec: MonthRecord, s: Student) => MonthRecord) =>
      mutate(studentId, (s) => ({
        months: { ...(s.months || {}), [monthKey]: fn(s.months?.[monthKey] || {}, s) },
      })),
    [mutate],
  );

  const calc = useMemo<CalcOptions>(() => ({ rounding: settings.rounding }), [settings.rounding]);

  const value = useMemo<Store>(
    () => ({
      students,
      loading,
      loadError,
      saving,
      settings,
      calc,
      reload,
      updateSettings,
      addStudent,
      mutate,
      mutateMany,
      deleteStudent,
      addEvent,
      removeEvent,
      updateEvent,
      updateMonth,
    }),
    [students, loading, loadError, saving, settings, calc, reload, updateSettings, addStudent, mutate, mutateMany, deleteStudent, addEvent, removeEvent, updateEvent, updateMonth],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
