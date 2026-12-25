import { CheckCircle2, ChevronLeft, Users } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { RollCountStrip } from '../../components/ui/RollStrip';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useCourse, useStudentAssignments } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState, formatOverdueBy, pluralize } from '../../lib/format';
import type {
  StudentAssignmentListItem,
  StudentAssignmentsResponse,
  StudentCourse,
} from '../../lib/types';
import { paths } from '../../routes/paths';

type Filter = 'all' | 'pending' | 'submitted' | 'overdue';
const FILTERS: Filter[] = ['all', 'pending', 'submitted', 'overdue'];
const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  pending: 'Pending',
  submitted: 'Submitted',
  overdue: 'Overdue',
};

function parseFilter(value: string | null): Filter {
  return value === 'pending' || value === 'submitted' || value === 'overdue' ? value : 'all';
}

function matchesFilter(item: StudentAssignmentListItem, filter: Filter): boolean {
  switch (filter) {
    case 'pending':
      return item.myStatus === 'pending' && !item.isOverdue;
    case 'submitted':
      return item.myStatus === 'submitted' || item.myStatus === 'submitted_late';
    case 'overdue':
      return item.isOverdue;
    default:
      return true;
  }
}

function statusOf(item: StudentAssignmentListItem): StatusKind {
  if (item.myStatus === 'submitted') return 'submitted';
  if (item.myStatus === 'submitted_late') return 'submitted_late';
  return item.isOverdue ? 'overdue' : 'pending';
}

function filterCounts(summary: StudentAssignmentsResponse['summary']): Record<Filter, number> {
  return {
    all: summary.total,
    pending: summary.pending,
    submitted: summary.submitted + summary.submittedLate,
    overdue: summary.overdue,
  };
}

function CourseSummary({ course }: { course: StudentCourse }) {
  return (
    <section
      aria-label="Course progress"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Acknowledgement progress</h2>
        <p className="text-sm text-muted tabular">
          {course.assignmentCount === 0
            ? 'No assignments yet'
            : `${course.acknowledgedCount} of ${course.assignmentCount} acknowledged`}
        </p>
      </div>
      {course.assignmentCount > 0 ? (
        <>
          <ProgressBar
            className="mt-3"
            value={course.completionPct}
            label={`${course.acknowledgedCount} of ${course.assignmentCount} assignments acknowledged`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span className="text-muted tabular">
              {pluralize(course.pendingCount, 'assignment')} pending
            </span>
            {course.overduePendingCount > 0 ? (
              <span className="font-medium text-danger-text tabular">
                {course.overduePendingCount} overdue
              </span>
            ) : null}
            <span className="ml-auto font-medium text-ink tabular">{course.completionPct}%</span>
          </div>
        </>
      ) : (
        <p className="mt-2 text-muted">
          Your professor hasn&apos;t posted any assignments for this course yet.
        </p>
      )}
    </section>
  );
}

function AssignmentRow({ item }: { item: StudentAssignmentListItem }) {
  const dueRelative = item.isOverdue ? formatOverdueBy(item.dueDate) : formatDueState(item.dueDate);
  const acknowledged = item.myStatus !== 'pending';
  const statusKind = statusOf(item);
  return (
    <li className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_15rem_11rem] lg:items-center lg:gap-4 lg:px-6">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
            acknowledged
              ? 'border-primary bg-primary text-surface'
              : item.isOverdue
                ? 'border-danger-text/40 bg-danger-tint text-danger-text'
                : 'border-border-strong bg-inset text-muted',
          )}
        >
          {acknowledged ? (
            <CheckCircle2 strokeWidth={1.5} className="h-4 w-4" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
          )}
        </span>
        <div className="min-w-0">
          <Link
            to={paths.assignment(item.id)}
            title={item.title}
            className="action-link block break-words rounded-sm text-base font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {item.title}
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <SubmissionTypeBadge type={item.submissionType} />
            {item.groupProgress ? (
              <span className="inline-flex items-center gap-2 text-sm text-muted">
                <RollCountStrip
                  confirmed={item.groupProgress.confirmed}
                  expected={item.groupProgress.expected}
                  size="sm"
                />
                <span className="tabular">
                  {item.groupProgress.groupName}: {item.groupProgress.confirmed} of{' '}
                  {item.groupProgress.expected}
                </span>
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-4 lg:block">
        <span className="text-sm text-muted lg:sr-only">Due</span>
        <div className="text-right lg:text-left">
          <p className="text-sm text-ink tabular">{formatDateTime(item.dueDate)}</p>
          <p
            className={cn(
              'text-sm tabular',
              item.isOverdue ? 'font-medium text-danger-text' : 'text-muted',
            )}
          >
            {dueRelative}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 lg:justify-end">
        <span className="text-sm text-muted lg:sr-only">Status</span>
        <StatusBadge kind={statusKind} />
      </div>
    </li>
  );
}

export function StudentCoursePage() {
  const { courseId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const filter = parseFilter(searchParams.get('status'));
  const courseQuery = useCourse(courseId);
  const assignmentsQuery = useStudentAssignments(courseId);
  const course = courseQuery.data;
  useDocumentTitle(course ? `${course.code} · ${course.title}` : 'Course');

  const backLink = (
    <Link
      to={paths.app}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      Your courses
    </Link>
  );

  if (courseQuery.isPending || assignmentsQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <SkeletonRows rows={1} label="Loading course" />
        <SkeletonRows rows={2} label="Loading course progress" />
        <SkeletonRows rows={5} label="Loading course assignments" />
      </div>
    );
  }

  const courseForbidden =
    courseQuery.isError &&
    isApiError(courseQuery.error) &&
    [403, 404].includes(courseQuery.error.status);
  const unavailable = (courseQuery.isError && !courseForbidden) || assignmentsQuery.isError;

  if (unavailable) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <ErrorState
          title="Couldn't load this course."
          description="Check your connection and try again."
          onRetry={() => {
            if (courseQuery.isError) void courseQuery.refetch();
            if (assignmentsQuery.isError) void assignmentsQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (!course || courseQuery.isError || !('assignmentCount' in course) || !assignmentsQuery.data) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h1 className="font-display text-3xl font-medium text-ink">
            This course isn&apos;t available to you.
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            It may have been removed, or you may not be enrolled in it.
          </p>
          <div className="mt-6">
            <Link to={paths.app} className={buttonClass('primary', 'md')}>
              Back to your courses
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const studentCourse = course as StudentCourse;
  const { assignments, summary } = assignmentsQuery.data;
  const counts = filterCounts(summary);
  const visible = assignments.filter((item) => matchesFilter(item, filter));

  return (
    <div className="flex flex-col gap-6">
      {backLink}

      <PageHeader
        title={studentCourse.title}
        subtitle={
          <>
            <span className="font-mono text-xs font-medium text-primary">{studentCourse.code}</span>{' '}
            · {studentCourse.professorName}
          </>
        }
      />

      {studentCourse.description ? (
        <p className="prose-measure text-base leading-relaxed text-muted">
          {studentCourse.description}
        </p>
      ) : null}

      <CourseSummary course={studentCourse} />

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <Users
            aria-hidden="true"
            strokeWidth={1.5}
            className="mt-1 h-5 w-5 shrink-0 text-muted"
          />
          <div>
            <h2 className="text-sm font-semibold text-ink">
              {studentCourse.group
                ? `Group: ${studentCourse.group.name}`
                : 'No group for this course'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {studentCourse.group
                ? studentCourse.group.isLeader
                  ? 'You are the group leader, so you can acknowledge group assignments for everyone.'
                  : 'Only your group leader can acknowledge group assignments for this course.'
                : 'Group assignments require you to join or create a group for this course.'}
            </p>
          </div>
        </div>
        <Link
          to={paths.groupForCourse(studentCourse.id)}
          className={buttonClass('secondary', 'md', 'shrink-0')}
        >
          {studentCourse.group ? 'Manage group' : 'Join or create a group'}
        </Link>
      </div>

      <section aria-labelledby="course-assignments-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2
            id="course-assignments-heading"
            className="font-display text-2xl font-medium text-ink"
          >
            Assignments
          </h2>
          {summary.total > 0 ? (
            <nav aria-label="Filter assignments by status">
              <ul className="flex flex-wrap gap-1 rounded-md border border-border bg-inset p-1">
                {FILTERS.map((value) => {
                  const active = value === filter;
                  const base = paths.studentCourse(courseId);
                  const to = value === 'all' ? base : `${base}?status=${value}`;
                  return (
                    <li key={value}>
                      <Link
                        to={to}
                        replace
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'touch-target inline-flex h-9 items-center gap-2 rounded-sm border px-3 text-sm font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-inset',
                          active
                            ? 'border-border bg-surface text-ink'
                            : 'border-transparent text-muted hover:text-ink',
                        )}
                      >
                        {FILTER_LABEL[value]}
                        <span className="text-muted tabular">{counts[value]}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          ) : null}
        </div>

        {summary.total === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h3 className="font-display text-2xl font-medium text-ink">No assignments yet.</h3>
            <p className="mt-2 max-w-prose text-muted">
              Your professor hasn&apos;t posted any assignments for this course.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h3 className="font-display text-2xl font-medium text-ink">
              No {FILTER_LABEL[filter].toLowerCase()} assignments.
            </h3>
            <p className="mt-2 text-muted">
              <Link
                to={paths.studentCourse(courseId)}
                className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Show all
              </Link>
            </p>
          </div>
        ) : (
          <div className="record-list">
            <div
              aria-hidden="true"
              className="register-heading hidden grid-cols-[minmax(0,1fr)_15rem_11rem] gap-4 px-6 py-3 lg:grid"
            >
              <span>Assignment</span>
              <span>Due date</span>
              <span className="text-right">Status</span>
            </div>
            <ul className="divide-y divide-border">
              {visible.map((item) => (
                <AssignmentRow key={item.id} item={item} />
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
