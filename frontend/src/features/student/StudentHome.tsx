import { ArrowRight, Clock, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { RollCountStrip } from '../../components/ui/RollStrip';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useStudentAssignments, useStudentCourses } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState, formatOverdueBy, pluralize } from '../../lib/format';
import type { StudentAssignmentListItem, StudentCourse } from '../../lib/types';
import { paths } from '../../routes/paths';

function CourseCard({ course }: { course: StudentCourse }) {
  return (
    <li className="h-full">
      <Link
        to={paths.studentCourse(course.id)}
        className="course-card group flex h-full flex-col gap-4 rounded-lg border border-border bg-surface p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-medium text-primary">{course.code}</p>
            <h3 className="mt-1 break-words font-display text-2xl font-medium leading-snug text-ink group-hover:text-primary">
              {course.title}
            </h3>
            <p className="mt-1 text-sm text-muted">{course.professorName}</p>
          </div>
          <ArrowRight
            aria-hidden="true"
            strokeWidth={1.5}
            className="mt-1 h-5 w-5 shrink-0 text-muted transition-transform duration-120 group-hover:translate-x-0.5 group-hover:text-primary"
          />
        </div>

        <div className="mt-auto flex flex-col gap-3">
          {course.assignmentCount === 0 ? (
            <p className="text-sm text-muted">No assignments posted yet.</p>
          ) : (
            <>
              <ProgressBar
                value={course.completionPct}
                label={`${course.acknowledgedCount} of ${course.assignmentCount} assignments acknowledged`}
              />
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm tabular">
                <span className="text-muted">
                  {course.acknowledgedCount} of {course.assignmentCount} acknowledged
                </span>
                <span className="font-medium text-ink">{course.completionPct}%</span>
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {course.pendingCount > 0 ? (
              <span className="text-muted tabular">
                {pluralize(course.pendingCount, 'assignment')} pending
              </span>
            ) : course.assignmentCount > 0 ? (
              <span className="font-medium text-success-text">All caught up</span>
            ) : null}
            {course.overduePendingCount > 0 ? (
              <span className="font-medium text-danger-text tabular">
                {course.overduePendingCount} overdue
              </span>
            ) : null}
            {course.group ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
                <Users aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5" />
                {course.group.name}
                {course.group.isLeader ? ' · You lead' : ''}
              </span>
            ) : (
              <span className="text-xs text-muted">No group yet</span>
            )}
          </div>
        </div>
      </Link>
    </li>
  );
}

function NextDue({ item }: { item: StudentAssignmentListItem }) {
  const groupNote = item.groupProgress
    ? `${item.groupProgress.groupName}: ${item.groupProgress.confirmed} of ${item.groupProgress.expected} confirmed`
    : null;
  return (
    <section
      aria-labelledby="next-due-title"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-primary">{formatDueState(item.dueDate)}</p>
        <p className="text-sm text-muted">
          {item.course.code} · {item.course.title}
        </p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h2 id="next-due-title" className="break-words font-display text-3xl font-medium text-ink">
          <Link
            to={paths.assignment(item.id)}
            className="action-link rounded-sm transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {item.title}
          </Link>
        </h2>
        <SubmissionTypeBadge type={item.submissionType} />
      </div>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {item.groupProgress ? (
            <>
              <RollCountStrip
                confirmed={item.groupProgress.confirmed}
                expected={item.groupProgress.expected}
                size="sm"
              />
              <span className="text-sm text-muted tabular">{groupNote}</span>
            </>
          ) : null}
          <span className="text-sm text-muted tabular">Due {formatDateTime(item.dueDate)}</span>
        </div>
        <Link to={paths.assignment(item.id)} className={buttonClass('primary', 'md', 'shrink-0')}>
          Open assignment
        </Link>
      </div>
    </section>
  );
}

function TermSummary({
  summary,
}: {
  summary: NonNullable<ReturnType<typeof useStudentAssignments>['data']>['summary'];
}) {
  const done = summary.submitted + summary.submittedLate;
  return (
    <section
      aria-label="This term"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">This term</h2>
        <p className="text-sm text-muted tabular">
          {summary.total === 0 ? 'No assignments yet' : `${done} of ${summary.total} acknowledged`}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span className="flex items-center gap-2">
          <span className="text-muted">On time</span>
          <span className="font-medium text-ink tabular">{summary.submitted}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted">Late</span>
          <span className="font-medium text-ink tabular">{summary.submittedLate}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted">Pending</span>
          <span className="font-medium text-ink tabular">{summary.pending}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted">Overdue</span>
          <span
            className={cn(
              'font-medium tabular',
              summary.overdue > 0 ? 'text-danger-text' : 'text-ink',
            )}
          >
            {summary.overdue}
          </span>
        </span>
      </div>
    </section>
  );
}

export function StudentHome() {
  useDocumentTitle('Your courses');
  const coursesQuery = useStudentCourses();
  const assignmentsQuery = useStudentAssignments();

  if (coursesQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your courses" subtitle="Open a course to see its assignments." />
        <SkeletonRows rows={3} label="Loading your courses" />
        <SkeletonRows rows={4} label="Loading course cards" />
      </div>
    );
  }

  if (coursesQuery.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your courses" subtitle="Open a course to see its assignments." />
        <ErrorState
          title="Couldn't load your courses."
          description="Check your connection and try again."
          onRetry={() => void coursesQuery.refetch()}
        />
      </div>
    );
  }

  const courses = coursesQuery.data;
  const assignments = assignmentsQuery.data?.assignments ?? [];
  const summary = assignmentsQuery.data?.summary ?? null;
  const nextDue = assignments.find(
    (item) => item.myStatus === 'pending' && !item.isOverdue && item.state === 'active',
  );
  const overdue = assignments.filter((item) => item.isOverdue);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Your courses"
        subtitle="Open a course to see its assignments and acknowledge your submissions."
      />

      {summary && summary.total > 0 ? <TermSummary summary={summary} /> : null}

      {nextDue ? <NextDue item={nextDue} /> : null}

      {overdue.length > 0 ? (
        <section
          aria-labelledby="overdue-heading"
          className="rounded-lg border border-danger-text/30 bg-danger-tint/40 p-4 sm:p-6"
        >
          <h2
            id="overdue-heading"
            className="flex items-center gap-2 text-sm font-semibold text-danger-text"
          >
            <Clock aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
            {overdue.length === 1
              ? '1 assignment is overdue'
              : `${overdue.length} assignments are overdue`}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {overdue.slice(0, 4).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
              >
                <Link
                  to={paths.assignment(item.id)}
                  className="rounded-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {item.title}
                </Link>
                <span className="text-danger-text tabular">
                  {item.course.code} · {formatOverdueBy(item.dueDate)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="courses-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="courses-heading" className="font-display text-2xl font-medium text-ink">
            Enrolled courses
          </h2>
          <span className="text-sm text-muted tabular">{pluralize(courses.length, 'course')}</span>
        </div>

        {courses.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h3 className="font-display text-2xl font-medium text-ink">
              You aren&apos;t enrolled in any courses yet.
            </h3>
            <p className="mt-2 max-w-prose text-muted">
              Your courses will appear here once your professor adds you to a course.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
