import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { RelativeTime } from '../../components/ui/RelativeTime';
import { SkeletonRows } from '../../components/ui/Skeleton';
import {
  useProfessorAssignments,
  useProfessorCourses,
  useProfessorOverview,
} from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatDateTime, formatDueState, pluralize } from '../../lib/format';
import type { ProfessorCourse } from '../../lib/types';
import { paths } from '../../routes/paths';

const panel = 'rounded-lg border border-border bg-surface';

function PanelHeading({ id, title, aside }: { id: string; title: string; aside?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border p-4 sm:px-6 sm:py-4">
      <h2 id={id} className="font-display text-2xl font-medium text-ink">
        {title}
      </h2>
      {aside ? <span className="shrink-0 text-sm text-muted tabular">{aside}</span> : null}
    </div>
  );
}

function StatCell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="p-4 sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-medium text-ink tabular">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted tabular">{sub}</p> : null}
    </div>
  );
}

function CourseCard({ course }: { course: ProfessorCourse }) {
  return (
    <li className="h-full">
      <Link
        to={paths.professorCourse(course.id)}
        className="course-card group flex h-full flex-col gap-4 rounded-lg border border-border bg-surface p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-medium text-primary">{course.code}</p>
            <h3 className="mt-1 break-words font-display text-2xl font-medium leading-snug text-ink group-hover:text-primary">
              {course.title}
            </h3>
          </div>
          <ArrowRight
            aria-hidden="true"
            strokeWidth={1.5}
            className="mt-1 h-5 w-5 shrink-0 text-muted transition-transform duration-120 group-hover:translate-x-0.5 group-hover:text-primary"
          />
        </div>
        <div className="mt-auto flex flex-col gap-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted tabular">
            <span>{pluralize(course.studentCount, 'student')}</span>
            <span>{pluralize(course.groupCount, 'group')}</span>
            <span>{pluralize(course.assignmentCount, 'assignment')}</span>
          </div>
          {course.expectedCount === 0 ? (
            <p className="text-sm text-muted">No submissions to track yet.</p>
          ) : (
            <>
              <ProgressBar
                value={course.completionPct}
                label={`${course.acknowledgedCount} of ${course.expectedCount} submissions acknowledged`}
              />
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm tabular">
                <span className="text-muted">
                  {course.acknowledgedCount} of {course.expectedCount} acknowledged
                </span>
                <span className="font-medium text-ink">{course.completionPct}%</span>
              </div>
              {course.overduePendingCount > 0 ? (
                <p className="text-sm font-medium text-danger-text tabular">
                  {course.overduePendingCount} overdue
                </p>
              ) : null}
            </>
          )}
        </div>
      </Link>
    </li>
  );
}

export function ProfessorOverview() {
  useDocumentTitle('Overview');
  const overviewQuery = useProfessorOverview();
  const coursesQuery = useProfessorCourses();
  const assignmentsQuery = useProfessorAssignments();

  if (overviewQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Overview" />
        <SkeletonRows rows={1} label="Loading overview summary" />
        <SkeletonRows rows={3} label="Loading your courses" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <SkeletonRows
            rows={5}
            label="Loading completion by assignment"
            className="lg:col-span-2"
          />
          <SkeletonRows rows={4} label="Loading due soon" />
        </div>
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Overview" />
        <ErrorState
          title="Couldn't load the overview."
          description="Check your connection and try again."
          onRetry={() => void overviewQuery.refetch()}
        />
      </div>
    );
  }

  const data = overviewQuery.data;
  const courses = coursesQuery.data ?? [];
  const assignments = assignmentsQuery.data ?? [];
  const noAssignments = data.counts.assignments === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        actions={
          <Link to={paths.professorAssignmentNew} className={buttonClass('primary', 'md')}>
            New assignment
          </Link>
        }
      />

      <section
        aria-label="Course register summary"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-5"
      >
        <div className="bg-surface">
          <StatCell label="Courses" value={String(data.counts.courses)} />
        </div>
        <div className="bg-surface">
          <StatCell label="Students" value={String(data.counts.students)} />
        </div>
        <div className="bg-surface">
          <StatCell label="Groups" value={String(data.counts.groups)} />
        </div>
        <div className="bg-surface">
          <StatCell label="Active work" value={String(data.counts.activeAssignments)} />
        </div>
        <div className="col-span-2 bg-surface lg:col-span-1">
          <StatCell
            label="Completion"
            value={`${data.completion.pct}%`}
            sub={`${data.completion.confirmed} of ${data.completion.expected} acknowledgements`}
          />
        </div>
      </section>

      <section aria-labelledby="courses-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="courses-heading" className="font-display text-2xl font-medium text-ink">
            Courses you teach
          </h2>
          <span className="text-sm text-muted tabular">{pluralize(courses.length, 'course')}</span>
        </div>
        {coursesQuery.isError ? (
          <div className={`${panel} p-4 sm:p-6`}>
            <p className="text-sm text-muted">
              Couldn&apos;t load your courses.{' '}
              <button
                type="button"
                onClick={() => void coursesQuery.refetch()}
                className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Try again
              </button>
            </p>
          </div>
        ) : courses.length === 0 ? (
          <div className={`${panel} p-6 sm:p-8`}>
            <h3 className="font-display text-2xl font-medium text-ink">No courses assigned yet.</h3>
            <p className="mt-2 max-w-prose text-muted">
              Courses you teach will appear here with student, group and submission counts.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </ul>
        )}
      </section>

      {noAssignments ? (
        <section className={`${panel} p-6 sm:p-8`}>
          <h2 className="font-display text-2xl font-medium text-ink">No assignments yet.</h2>
          <p className="mt-2 max-w-prose text-muted">
            Post the first one so students have something to acknowledge.
          </p>
          <div className="mt-6">
            <Link to={paths.professorAssignmentNew} className={buttonClass('primary', 'md')}>
              New assignment
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <section aria-labelledby="completion-heading" className={panel}>
              <PanelHeading
                id="completion-heading"
                title="Completion by assignment"
                aside={`${data.counts.activeAssignments} active`}
              />
              {assignmentsQuery.isPending ? (
                <div className="p-4 sm:p-6">
                  <SkeletonRows rows={4} label="Loading assignments" className="border-0" />
                </div>
              ) : assignmentsQuery.isError ? (
                <div className="p-4 sm:p-6">
                  <p className="text-sm text-muted">
                    Couldn&apos;t load assignments.{' '}
                    <button
                      type="button"
                      onClick={() => void assignmentsQuery.refetch()}
                      className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    >
                      Try again
                    </button>
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {assignments.map((assignment) => (
                    <li key={assignment.id} className="p-4 sm:px-6 sm:py-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-medium text-primary">
                            {assignment.course.code}
                          </p>
                          <Link
                            to={paths.professorAssignment(assignment.id)}
                            title={assignment.title}
                            className="break-words rounded-sm text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                          >
                            {assignment.title}
                          </Link>
                          <p className="mt-1 text-sm text-muted tabular">
                            {formatDateTime(assignment.dueDate)}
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
                                <span className="font-medium text-ink">
                                  {assignment.completionPct}%
                                </span>
                              </p>
                              {assignment.overduePendingCount > 0 ? (
                                <p className="mt-1 text-sm font-medium text-danger-text tabular">
                                  {assignment.overduePendingCount} overdue
                                </p>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="recent-heading" className={panel}>
              <PanelHeading id="recent-heading" title="Recent acknowledgements" />
              {data.recentConfirmations.length === 0 ? (
                <p className="p-4 text-sm text-muted sm:px-6">No acknowledgements yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.recentConfirmations.map((item) => (
                    <li
                      key={item.submissionId}
                      className="flex flex-col gap-1 p-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 sm:px-6 sm:py-3"
                    >
                      <p className="min-w-0 break-words text-sm text-ink">
                        <span className="font-medium">{item.actorName}</span>
                        {item.groupLabel ? (
                          <span className="text-muted"> for {item.groupLabel}</span>
                        ) : null}{' '}
                        acknowledged{' '}
                        <Link
                          to={paths.professorAssignment(item.assignmentId)}
                          className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                        >
                          {item.assignmentTitle}
                        </Link>{' '}
                        <span className="text-muted">({item.courseCode})</span>
                      </p>
                      <p className="flex shrink-0 items-center gap-2 text-sm text-muted">
                        {item.timeliness === 'late' ? <StatusBadge kind="late" /> : null}
                        <RelativeTime iso={item.confirmedAt} />
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="flex flex-col gap-6">
            <section aria-labelledby="due-soon-heading" className={panel}>
              <PanelHeading id="due-soon-heading" title="Due in the next 48 hours" />
              {data.dueSoon.length === 0 ? (
                <p className="p-4 text-sm text-muted sm:px-6">
                  Nothing is due in the next 48 hours.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.dueSoon.map((item) => (
                    <li key={item.id} className="p-4 sm:px-6 sm:py-3">
                      <p className="font-mono text-xs font-medium text-primary">
                        {item.course.code}
                      </p>
                      <Link
                        to={paths.professorAssignment(item.id)}
                        title={item.title}
                        className="block break-words rounded-sm text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      >
                        {item.title}
                      </Link>
                      <p className="mt-1 text-sm text-muted tabular">
                        {formatDueState(item.dueDate)}. {pluralize(item.pendingCount, 'student')}{' '}
                        pending of {item.eligibleCount}.
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="attention-heading" className={panel}>
              <PanelHeading id="attention-heading" title="Groups needing attention" />
              {data.attentionGroups.length === 0 ? (
                <p className="p-4 text-sm text-muted sm:px-6">
                  Every group is up to date on current work.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.attentionGroups.slice(0, 5).map((group) => (
                    <li
                      key={group.id}
                      className="flex flex-col gap-1 p-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:px-6 sm:py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-medium text-primary">
                          {group.courseCode}
                        </p>
                        <Link
                          to={paths.professorGroups}
                          title={group.name}
                          className="break-words rounded-sm text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                        >
                          {group.name}
                        </Link>
                      </div>
                      <p className="text-sm text-muted tabular">
                        <span>{group.pendingCount} pending</span>
                        {group.overduePendingCount > 0 ? (
                          <span className="font-medium text-danger-text">
                            {', '}
                            {group.overduePendingCount} overdue
                          </span>
                        ) : null}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
