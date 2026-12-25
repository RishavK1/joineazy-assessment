import type { RouteObject } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { ForbiddenRoute } from './features/errors/ForbiddenPage';
import { NotFoundPage } from './features/errors/NotFoundPage';
import { RouteErrorPage } from './features/errors/RouteErrorPage';
import { LandingPage } from './features/landing/LandingPage';
import { AssignmentFormPage } from './features/professor/AssignmentFormPage';
import { ProfessorAssignmentDetail } from './features/professor/ProfessorAssignmentDetail';
import { ProfessorAssignments } from './features/professor/ProfessorAssignments';
import { ProfessorCoursePage } from './features/professor/ProfessorCoursePage';
import { ProfessorGroups } from './features/professor/ProfessorGroups';
import { ProfessorOverview } from './features/professor/ProfessorOverview';
import { ProfessorStudentDetail } from './features/professor/ProfessorStudentDetail';
import { ProfessorStudents } from './features/professor/ProfessorStudents';
import { StudentAssignmentDetail } from './features/student/StudentAssignmentDetail';
import { StudentCoursePage } from './features/student/StudentCoursePage';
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
                  { path: 'courses/:courseId', element: <StudentCoursePage /> },
                  { path: 'assignments/:id', element: <StudentAssignmentDetail /> },
                  { path: 'group', element: <StudentGroup /> },
                ],
              },
              {
                path: '/professor',
                element: <RequireRole role="professor" />,
                children: [
                  { index: true, element: <ProfessorOverview /> },
                  { path: 'courses/:courseId', element: <ProfessorCoursePage /> },
                  { path: 'assignments', element: <ProfessorAssignments /> },
                  { path: 'assignments/new', element: <AssignmentFormPage /> },
                  { path: 'assignments/:id', element: <ProfessorAssignmentDetail /> },
                  { path: 'assignments/:id/edit', element: <AssignmentFormPage /> },
                  { path: 'groups', element: <ProfessorGroups /> },
                  { path: 'students', element: <ProfessorStudents /> },
                  { path: 'students/:id', element: <ProfessorStudentDetail /> },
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
