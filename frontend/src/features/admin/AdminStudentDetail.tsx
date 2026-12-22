import { ChevronLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useAdminStudentDetail } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { formatDateTime, formatDueState } from '../../lib/format';
import type { AdminStudentDetail as Detail } from '../../lib/types';
import { paths } from '../../routes/paths';

const panel = 'rounded-lg border border-border bg-surface';

const STATUS_KIND: Record<Detail['assignments'][number]['status'], StatusKind> = {
  confirmed: 'confirmed',
  confirmed_late: 'confirmed_late',
  pending: 'pending',
  overdue: 'overdue',
};

export function AdminStudentDetail() {
  const { id = '' } = useParams();
  const query = useAdminStudentDetail(id);
  const detail = query.data;
  useDocumentTitle(detail ? detail.student.fullName : 'Student');

  const backLink = (
    <Link
      to={paths.adminStudents}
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
              The account may have been removed. Head back to the list to pick another student.
            </p>
            <div className="mt-6">
              <Link to={paths.adminStudents} className={buttonClass('primary', 'md')}>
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
  const { student, assignments } = detail;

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
            {student.group ? <span>{student.group.name}</span> : <span>No group</span>}
          </span>
        }
      />

      <section aria-labelledby="student-summary-heading" className={`${panel} p-4 sm:p-6`}>
        <h2 id="student-summary-heading" className="text-sm font-semibold text-ink">
          Submission progress
        </h2>
        {student.eligibleCount === 0 ? (
          <p className="mt-3 text-muted">No assignments are assigned to this student yet.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-muted tabular">
                Submitted {student.confirmedCount} of {student.eligibleCount}
              </p>
              <p className="font-display text-3xl font-medium text-ink tabular">
                {student.completionPct}%
              </p>
            </div>
            <ProgressBar
              value={student.completionPct}
              label={`${student.confirmedCount} of ${student.eligibleCount} confirmed`}
            />
          </div>
        )}
      </section>

      <section aria-labelledby="student-assignments-heading" className="flex flex-col gap-4">
        <h2 id="student-assignments-heading" className="font-display text-2xl font-medium text-ink">
          Assignments
        </h2>
        {assignments.length === 0 ? (
          <div className={`${panel} p-6`}>
            <p className="text-muted">No assignments are assigned to this student yet.</p>
          </div>
        ) : (
          <div className="record-list">
            <div
              aria-hidden="true"
              className="register-heading hidden grid-cols-[minmax(0,1.5fr)_12rem_9rem_10rem_11rem] gap-4 px-6 py-3 lg:grid"
            >
              <span>Assignment</span>
              <span>Due date</span>
              <span>Assigned to</span>
              <span>Status</span>
              <span>Confirmed at</span>
            </div>
            <ul className="divide-y divide-border">
              {assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1.5fr)_12rem_9rem_10rem_11rem] lg:items-center lg:gap-4 lg:px-6"
                >
                  <div className="min-w-0">
                    <Link
                      to={paths.adminAssignment(assignment.id)}
                      title={assignment.title}
                      className="action-link break-words rounded-sm text-sm font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    >
                      {assignment.title}
                    </Link>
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
                  <div className="flex items-baseline justify-between gap-4 lg:block">
                    <span className="text-sm text-muted lg:sr-only">Target</span>
                    <span className="text-sm text-ink">
                      {assignment.targetType === 'all' ? 'All students' : 'Specific groups'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 lg:justify-start">
                    <span className="text-sm text-muted lg:sr-only">Status</span>
                    <StatusBadge kind={STATUS_KIND[assignment.status]} />
                  </div>
                  <div className="flex items-baseline justify-between gap-4 lg:block">
                    <span className="text-sm text-muted lg:sr-only">Confirmed at</span>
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
