import { ChevronLeft, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useCourse, useProfessorAssignments, useProfessorGroups } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { formatDateTime, formatDueState, pluralize } from '../../lib/format';
import type { ProfessorCourse } from '../../lib/types';
import { paths } from '../../routes/paths';

const panel = 'rounded-lg border border-border bg-surface';

function StatCell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-surface p-4 sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-medium text-ink tabular">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted tabular">{sub}</p> : null}
    </div>
  );
}

export function ProfessorCoursePage() {
  const { courseId = '' } = useParams();
  const courseQuery = useCourse(courseId);
  const assignmentsQuery = useProfessorAssignments(courseId);
  const groupsQuery = useProfessorGroups(courseId);
  const course = courseQuery.data;
  useDocumentTitle(course ? `${course.code} · ${course.title}` : 'Course');

  const backLink = (
    <Link
      to={paths.professor}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      Overview
    </Link>
  );

  if (courseQuery.isPending || assignmentsQuery.isPending || groupsQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <SkeletonRows rows={1} label="Loading course" />
        <SkeletonRows rows={2} label="Loading course statistics" />
        <SkeletonRows rows={5} label="Loading course assignments" />
      </div>
    );
  }

  const notFound =
    courseQuery.isError && isApiError(courseQuery.error) && courseQuery.error.status === 404;
  if (notFound) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <section className={`${panel} p-6 sm:p-8`}>
          <h1 className="font-display text-3xl font-medium text-ink">
            This course isn&apos;t available to you.
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            It may have been removed, or it belongs to another professor.
          </p>
          <div className="mt-6">
            <Link to={paths.professor} className={buttonClass('primary', 'md')}>
              Back to overview
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (courseQuery.isError || assignmentsQuery.isError || groupsQuery.isError) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <ErrorState
          title="Couldn't load this course."
          description="Check your connection and try again."
          onRetry={() => {
            if (courseQuery.isError) void courseQuery.refetch();
            if (assignmentsQuery.isError) void assignmentsQuery.refetch();
            if (groupsQuery.isError) void groupsQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (!course || !('studentCount' in course)) return null;
  const professorCourse = course as ProfessorCourse;
  const assignments = assignmentsQuery.data ?? [];
  const groups = groupsQuery.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      {backLink}

      <PageHeader
        title={professorCourse.title}
        subtitle={
          <>
            <span className="font-mono text-xs font-medium text-primary">
              {professorCourse.code}
            </span>{' '}
            · {teacherName(professorCourse)}
          </>
        }
        actions={
          <Link
            to={paths.professorAssignmentNewForCourse(professorCourse.id)}
            className={buttonClass('primary', 'md')}
          >
            New assignment
          </Link>
        }
      />

      {professorCourse.description ? (
        <p className="prose-measure text-base leading-relaxed text-muted">
          {professorCourse.description}
        </p>
      ) : null}

      <section
        aria-label="Course summary"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-5"
      >
        <StatCell label="Students" value={String(professorCourse.studentCount)} />
        <StatCell label="Groups" value={String(professorCourse.groupCount)} />
        <StatCell
          label="Assignments"
          value={String(professorCourse.assignmentCount)}
          sub={`${professorCourse.activeAssignmentCount} active`}
        />
        <StatCell
          label="Completion"
          value={`${professorCourse.completionPct}%`}
          sub={`${professorCourse.acknowledgedCount} of ${professorCourse.expectedCount}`}
        />
        <StatCell
          label="Pending"
          value={String(professorCourse.pendingCount)}
          sub={
            professorCourse.overduePendingCount > 0
              ? `${professorCourse.overduePendingCount} overdue`
              : 'None overdue'
          }
        />
      </section>

      <section aria-labelledby="course-assignments-heading" className={panel}>
        <div className="flex items-baseline justify-between gap-4 border-b border-border p-4 sm:px-6 sm:py-4">
          <h2
            id="course-assignments-heading"
            className="font-display text-2xl font-medium text-ink"
          >
            Assignments
          </h2>
          <span className="text-sm text-muted tabular">
            {pluralize(assignments.length, 'assignment')}
          </span>
        </div>
        {assignments.length === 0 ? (
          <div className="p-4 sm:p-6">
            <p className="text-sm text-muted">
              No assignments in this course yet.{' '}
              <Link
                to={paths.professorAssignmentNewForCourse(professorCourse.id)}
                className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Create the first one
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {assignments.map((assignment) => (
              <li key={assignment.id} className="p-4 sm:px-6 sm:py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={paths.professorAssignment(assignment.id)}
                        title={assignment.title}
                        className="break-words rounded-sm text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      >
                        {assignment.title}
                      </Link>
                      <SubmissionTypeBadge type={assignment.submissionType} />
                      <StatusBadge kind={assignment.state} />
                    </div>
                    <p className="mt-1 text-sm text-muted tabular">
                      Due {formatDateTime(assignment.dueDate)} ·{' '}
                      {formatDueState(assignment.dueDate)}
                    </p>
                  </div>
                  <div className="sm:w-64 sm:shrink-0">
                    {assignment.eligibleCount === 0 ? (
                      <p className="text-sm text-muted">No eligible students yet</p>
                    ) : (
                      <>
                        <ProgressBar
                          value={assignment.completionPct}
                          label={`${assignment.confirmedCount} of ${assignment.eligibleCount} acknowledged`}
                        />
                        <p className="mt-2 flex items-center justify-between gap-4 text-sm text-muted tabular">
                          <span>
                            {assignment.confirmedCount} of {assignment.eligibleCount}
                          </span>
                          <span className="font-medium text-ink">{assignment.completionPct}%</span>
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="course-groups-heading" className={panel}>
        <div className="flex items-baseline justify-between gap-4 border-b border-border p-4 sm:px-6 sm:py-4">
          <h2 id="course-groups-heading" className="font-display text-2xl font-medium text-ink">
            Groups in this course
          </h2>
          <span className="text-sm text-muted tabular">{pluralize(groups.length, 'group')}</span>
        </div>
        {groups.length === 0 ? (
          <p className="p-4 text-sm text-muted sm:p-6">
            No groups have been formed for this course yet.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {groups.map((group) => (
              <li
                key={group.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:py-4"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <Users
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="mt-1 h-4 w-4 shrink-0 text-muted"
                  />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-ink">{group.name}</p>
                    <p className="mt-1 text-sm text-muted">
                      Leader: {group.leaderName} · {pluralize(group.memberCount, 'member')}
                    </p>
                  </div>
                </div>
                <div className="sm:w-64 sm:shrink-0">
                  {group.expectedConfirmations === 0 ? (
                    <p className="text-sm text-muted">No assignments yet</p>
                  ) : (
                    <>
                      <ProgressBar
                        value={group.completionPct}
                        label={`${group.confirmedCount} of ${group.expectedConfirmations} confirmed`}
                      />
                      <p className="mt-2 text-sm text-muted tabular">
                        {group.confirmedCount} of {group.expectedConfirmations} confirmed
                        {group.overduePendingCount > 0 ? (
                          <span className="font-medium text-danger-text">
                            {' '}
                            · {group.overduePendingCount} overdue
                          </span>
                        ) : null}
                      </p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function teacherName(course: ProfessorCourse): string {
  return course.professorName;
}
