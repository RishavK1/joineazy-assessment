import type { RouteObject } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AdminAssignmentDetail } from './features/admin/AdminAssignmentDetail';
import { AdminAssignments } from './features/admin/AdminAssignments';
import { AdminGroups } from './features/admin/AdminGroups';
import { AdminOverview } from './features/admin/AdminOverview';
import { AdminStudentDetail } from './features/admin/AdminStudentDetail';
import { AdminStudents } from './features/admin/AdminStudents';
import { AssignmentFormPage } from './features/admin/AssignmentFormPage';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { ForbiddenRoute } from './features/errors/ForbiddenPage';
import { NotFoundPage } from './features/errors/NotFoundPage';
import { RouteErrorPage } from './features/errors/RouteErrorPage';
import { LandingPage } from './features/landing/LandingPage';
import { StudentAssignmentDetail } from './features/student/StudentAssignmentDetail';
import { StudentGroup } from './features/student/StudentGroup';
import { StudentHome } from './features/student/StudentHome';
import { GuestOnly, RequireAuth, RequireRole } from './routes/guards';

/**
 * Route table. Paths are absolute under pathless layout routes so the guards
 * and the shell never appear in the URL.
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <LandingPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
      { path: '/forbidden', element: <ForbiddenRoute /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                path: '/app',
                element: <RequireRole role="student" />,
                children: [
                  { index: true, element: <StudentHome /> },
                  { path: 'assignments/:id', element: <StudentAssignmentDetail /> },
                  { path: 'group', element: <StudentGroup /> },
                ],
              },
              {
                path: '/admin',
                element: <RequireRole role="admin" />,
                children: [
                  { index: true, element: <AdminOverview /> },
                  { path: 'assignments', element: <AdminAssignments /> },
                  { path: 'assignments/new', element: <AssignmentFormPage /> },
                  { path: 'assignments/:id', element: <AdminAssignmentDetail /> },
                  { path: 'assignments/:id/edit', element: <AssignmentFormPage /> },
                  { path: 'groups', element: <AdminGroups /> },
                  { path: 'students', element: <AdminStudents /> },
                  { path: 'students/:id', element: <AdminStudentDetail /> },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
