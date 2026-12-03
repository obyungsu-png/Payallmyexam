import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  ListChecks,
  Loader2,
  MoreHorizontal,
  Receipt,
  Settings,
  Users,
  WifiOff,
} from 'lucide-react';
import { useStore } from '../data/store';
import { cx, Sheet } from './kit';

const MAIN = [
  { path: '/', label: '오늘', icon: CalendarCheck },
  { path: '/students', label: '학생', icon: Users },
  { path: '/billing', label: '정산', icon: Receipt },
  { path: '/log', label: '기록', icon: ListChecks },
];

const MORE = [
  { path: '/timetable', label: '주간 시간표', icon: CalendarDays },
  { path: '/performance', label: '수행평가', icon: ClipboardCheck },
  { path: '/settings', label: '설정', icon: Settings },
];

export function Layout() {
  const { settings, saving, loadError, reload } = useStore();
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const moreActive = MORE.some((m) => location.pathname.startsWith(m.path));

  return (
    <div className="min-h-dvh bg-[#F7F6F2] text-stone-900">
      {/* 상단 */}
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 md:h-16 md:px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5C518] text-[15px] font-black text-stone-900">
            {(settings.academyName || '학').slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-extrabold leading-tight">{settings.academyName || '수업료 관리'}</div>
            <div className="hidden text-xs text-stone-500 md:block">시간제 수업료 · 출결 · 명세서</div>
          </div>
          {saving && (
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-500">
              <Loader2 className="h-3 w-3 animate-spin" /> 저장 중
            </span>
          )}
          <nav className="hidden items-center gap-1 md:flex">
            {[...MAIN, ...MORE].map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  cx(
                    'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold transition-colors',
                    isActive ? 'bg-stone-900 text-white' : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900',
                  )
                }
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      {loadError && (
        <div className="mx-auto max-w-6xl px-4 pt-3 md:px-6">
          <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <WifiOff className="h-4 w-4 shrink-0" />
            <div className="flex-1">서버에 연결하지 못했습니다. 인터넷 연결을 확인해주세요.</div>
            <button onClick={() => reload()} className="font-bold underline">
              다시 시도
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] md:px-6 md:pt-8 md:pb-16">
        <Outlet />
      </main>

      {/* 모바일 하단 탭 */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {MAIN.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cx(
                  'flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold',
                  isActive ? 'text-stone-900' : 'text-stone-400',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={cx('h-[22px] w-[22px]', isActive && 'stroke-[2.4]')} />
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
          <button
            onClick={() => setMoreOpen(true)}
            className={cx('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold', moreActive ? 'text-stone-900' : 'text-stone-400')}
          >
            <MoreHorizontal className="h-[22px] w-[22px]" />
            더보기
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="더보기">
        <div className="space-y-1.5">
          {MORE.map((item) => (
            <button
              key={item.path}
              onClick={() => {
                setMoreOpen(false);
                navigate(item.path);
              }}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-3.5 text-left text-base font-bold text-stone-800 active:bg-stone-100"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100">
                <item.icon className="h-5 w-5" />
              </span>
              {item.label}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
