import { ChevronLeft, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useProfessorStudentDetail } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { formatDateTime, formatDueState, pluralize } from '../../lib/format';
import type { ProfessorStudentDetail as Detail } from '../../lib/types';
import { paths } from '../../routes/paths';

const panel = 'rounded-lg border border-border bg-surface';

const STATUS_KIND: Record<Detail['assignments'][number]['status'], StatusKind> = {
  confirmed: 'confirmed',
  confirmed_late: 'confirmed_late',
  pending: 'pending',
  overdue: 'overdue',
};

export function ProfessorStudentDetail() {
  const { id = '' } = useParams();
  const query = useProfessorStudentDetail(id);
  const detail = query.data;
  useDocumentTitle(detail ? detail.student.fullName : 'Student');

  const backLink = (
    <Link
      to={paths.professorStudents}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      Students
    </Link>
  );

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <SkeletonRows rows={1} label="Loading student" />
        <SkeletonRows rows={4} label="Loading student progress" />
      </div>
    );
  }

  if (query.isError) {
    const missing = isApiError(query.error) && query.error.status === 404;
    if (missing) {
      return (
        <div className="flex flex-col gap-6">
          {backLink}
          <section className={`${panel} p-6 sm:p-8`}>
            <h1 className="font-display text-3xl font-medium text-ink">
              This student could not be found.
            </h1>
            <p className="mt-2 max-w-prose text-muted">
              The account may have been removed, or the student isn&apos;t enrolled in any course
              you teach. Head back to the list to pick another student.
            </p>
            <div className="mt-6">
              <Link to={paths.professorStudents} className={buttonClass('primary', 'md')}>
                Back to students
              </Link>
            </div>
          </section>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <ErrorState
          title="Couldn't load this student."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  if (!detail) return null;
  const { student, groups, assignments } = detail;

  return (
    <div className="flex flex-col gap-6">
      {backLink}

      <PageHeader
        title={student.fullName}
        subtitle={
          <span className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
            <span className="break-all">{student.email}</span>
            <span className="font-mono text-[13px] text-ink tabular">
              {student.studentCode ?? 'No student ID'}
            </span>
            <span>{pluralize(student.courseCount, 'course')}</span>
          </span>
        }
      />

      <section aria-labelledby="student-summary-heading" className={`${panel} p-4 sm:p-6`}>
        <h2 id="student-summary-heading" className="text-sm font-semibold text-ink">
          Acknowledgement progress
        </h2>
        {student.eligibleCount === 0 ? (
          <p className="mt-3 text-muted">
            No assignments are eligible for this student in your courses yet.
          </p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-muted tabular">
                Acknowledged {student.confirmedCount} of {student.eligibleCount}
              </p>
              <p className="font-display text-3xl font-medium text-ink tabular">
                {student.completionPct}%
              </p>
            </div>
            <ProgressBar
              value={student.completionPct}
              label={`${student.confirmedCount} of ${student.eligibleCount} acknowledged`}
            />
          </div>
        )}
      </section>

      <section aria-labelledby="student-groups-heading" className="flex flex-col gap-4">
        <h2 id="student-groups-heading" className="font-display text-2xl font-medium text-ink">
          Groups
        </h2>
        {groups.length === 0 ? (
          <div className={`${panel} p-6`}>
            <p className="text-muted">
              This student isn&apos;t in a group for any of your courses.
            </p>
          </div>
        ) : (
          <ul className={`${panel} divide-y divide-border`}>
            {groups.map((group) => (
              <li
                key={group.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <Users
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="mt-1 h-4 w-4 shrink-0 text-muted"
                  />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-ink">{group.name}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {group.course.code} · {group.course.title}
                    </p>
                  </div>
                </div>
                <span className="w-fit rounded-sm border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
                  {group.isLeader ? 'Group leader' : 'Member'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="student-assignments-heading" className="flex flex-col gap-4">
        <h2 id="student-assignments-heading" className="font-display text-2xl font-medium text-ink">
          Assignments
        </h2>
        {assignments.length === 0 ? (
          <div className={`${panel} p-6`}>
            <p className="text-muted">
              No assignments are eligible for this student in your courses yet.
            </p>
          </div>
        ) : (
          <div className="record-list">
            <div
              aria-hidden="true"
              className="register-heading hidden grid-cols-[minmax(0,1.5fr)_11rem_12rem_10rem_11rem] gap-4 px-6 py-3 lg:grid"
            >
              <span>Assignment</span>
              <span>Type</span>
              <span>Due date</span>
              <span>Status</span>
              <span>Acknowledged at</span>
            </div>
            <ul className="divide-y divide-border">
              {assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1.5fr)_11rem_12rem_10rem_11rem] lg:items-center lg:gap-4 lg:px-6"
                >
                  <div className="min-w-0">
                    <Link
                      to={paths.professorAssignment(assignment.id)}
                      title={assignment.title}
                      className="action-link break-words rounded-sm text-sm font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    >
                      {assignment.title}
                    </Link>
                    <p className="mt-1 break-words text-sm text-muted">
                      {assignment.course.code} · {assignment.course.title}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-4 lg:justify-start">
                    <span className="text-sm text-muted lg:sr-only">Type</span>
                    <SubmissionTypeBadge type={assignment.submissionType} />
                  </div>
                  <div className="flex items-baseline justify-between gap-4 lg:block">
                    <span className="text-sm text-muted lg:sr-only">Due</span>
                    <div className="text-right lg:text-left">
                      <p className="text-sm text-ink tabular">
                        {formatDateTime(assignment.dueDate)}
                      </p>
                      <p className="text-sm text-muted tabular">
                        {formatDueState(assignment.dueDate)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4 lg:justify-start">
                    <span className="text-sm text-muted lg:sr-only">Status</span>
                    <StatusBadge kind={STATUS_KIND[assignment.status]} />
                  </div>
                  <div className="flex items-baseline justify-between gap-4 lg:block">
                    <span className="text-sm text-muted lg:sr-only">Acknowledged at</span>
                    <span className="text-sm text-ink tabular">
                      {assignment.confirmedAt ? formatDateTime(assignment.confirmedAt) : 'Not yet'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
