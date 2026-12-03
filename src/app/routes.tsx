import { createBrowserRouter, Navigate } from 'react-router';
import { Layout } from './components/Layout';
import { Today } from './pages/Today';
import { Students } from './pages/Students';
import { Convert } from './pages/Convert';
import { Billing } from './pages/Billing';
import { Receipt } from './pages/Receipt';
import { Log } from './pages/Log';
import { Timetable } from './pages/Timetable';
import { Settings } from './pages/Settings';
import { Performance } from './pages/Performance';

export const router = createBrowserRouter([
  { path: '/receipt/:month/:id', Component: Receipt },
  {
    path: '/',
    Component: Layout,
    children: [
      { index: true, Component: Today },
      { path: 'students', Component: Students },
      { path: 'students/convert', Component: Convert },
      { path: 'billing', Component: Billing },
      { path: 'log', Component: Log },
      { path: 'timetable', Component: Timetable },
      { path: 'performance', Component: Performance },
      { path: 'settings', Component: Settings },
      // 이전 주소 호환
      { path: 'attendance', element: <Navigate to="/" replace /> },
      { path: 'schedule', element: <Navigate to="/timetable" replace /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
