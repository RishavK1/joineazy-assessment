import { Search, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button, buttonClass } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { inputClass, Select } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useProfessorAssignments, useProfessorCourses } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState } from '../../lib/format';
import type { ProfessorAssignmentListItem } from '../../lib/types';
import { paths } from '../../routes/paths';

type StateFilter = 'all' | 'active' | 'closed';
const STATE_FILTERS: StateFilter[] = ['all', 'active', 'closed'];
const STATE_LABEL: Record<StateFilter, string> = { all: 'All', active: 'Active', closed: 'Closed' };

function parseState(value: string | null): StateFilter {
  return value === 'active' || value === 'closed' ? value : 'all';
}

function AssignmentRecord({
  assignment,
  courseLabel,
}: {
  assignment: ProfessorAssignmentListItem;
  courseLabel: string;
}) {
  const dueState = formatDueState(assignment.dueDate);
  return (
    <li className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_9rem_12rem_12rem_6rem_7rem] lg:items-center lg:gap-4 lg:px-6">
      <div className="min-w-0">
        <Link
          to={paths.professorAssignment(assignment.id)}
          title={assignment.title}
          className="action-link block break-words rounded-sm text-base font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {assignment.title}
        </Link>
        <p className="mt-1 break-words text-sm text-muted">{courseLabel}</p>
      </div>

      <div className="flex items-center justify-between gap-3 lg:justify-start">
        <span className="text-sm text-muted lg:sr-only">Type</span>
        <SubmissionTypeBadge type={assignment.submissionType} />
      </div>

      <div className="flex items-baseline justify-between gap-4 lg:block">
        <span className="text-sm text-muted lg:sr-only">Due</span>
        <div className="text-right lg:text-left">
          <p className="text-sm text-ink tabular">{formatDateTime(assignment.dueDate)}</p>
          <p className="text-sm text-muted tabular">{dueState}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-muted lg:sr-only">Completion</span>
        {assignment.eligibleCount === 0 ? (
          <p className="text-sm text-muted md:text-left">No eligible students yet</p>
        ) : (
          <>
            <ProgressBar
              value={assignment.completionPct}
              label={`${assignment.confirmedCount} of ${assignment.eligibleCount} acknowledged`}
            />
            <p className="flex items-center justify-between gap-3 text-sm text-muted tabular">
              <span>
                {assignment.confirmedCount} of {assignment.eligibleCount}
              </span>
              <span className="font-medium text-ink">{assignment.completionPct}%</span>
            </p>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 lg:justify-start">
        <span className="text-sm text-muted lg:sr-only">State</span>
        <StatusBadge kind={assignment.state} />
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link
          to={paths.professorAssignment(assignment.id)}
          aria-label={`View ${assignment.title}`}
          className={buttonClass('ghost', 'sm', 'px-3')}
        >
          View
        </Link>
        <Link
          to={paths.professorAssignmentEdit(assignment.id)}
          aria-label={`Edit ${assignment.title}`}
          className={buttonClass('ghost', 'sm', 'px-3')}
        >
          Edit
        </Link>
      </div>
    </li>
  );
}

export function ProfessorAssignments() {
  useDocumentTitle('Assignments');
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const courseFilter = searchParams.get('courseId') ?? '';
  const stateFilter = parseState(searchParams.get('state'));
  const query = useProfessorAssignments();
  const coursesQuery = useProfessorCourses();

  const updateParams = (next: { q?: string; courseId?: string; state?: StateFilter }): void => {
    const params = new URLSearchParams(searchParams);
    if (next.q !== undefined) {
      if (next.q.trim() === '') params.delete('q');
      else params.set('q', next.q);
    }
    if (next.courseId !== undefined) {
      if (next.courseId === '') params.delete('courseId');
      else params.set('courseId', next.courseId);
    }
    if (next.state !== undefined) {
      if (next.state === 'all') params.delete('state');
      else params.set('state', next.state);
    }
    setSearchParams(params, { replace: true });
  };

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Assignments" />
        <SkeletonRows rows={6} label="Loading assignments" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Assignments" />
        <ErrorState
          title="Couldn't load assignments."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const all = query.data;
  const courses = coursesQuery.data ?? [];
  const needle = q.trim().toLowerCase();
  const visible = all.filter((assignment) => {
    if (courseFilter && assignment.course.id !== courseFilter) return false;
    if (stateFilter !== 'all' && assignment.state !== stateFilter) return false;
    if (
      needle &&
      !assignment.title.toLowerCase().includes(needle) &&
      !assignment.course.code.toLowerCase().includes(needle)
    ) {
      return false;
    }
    return true;
  });

  const clearFilters = (): void => setSearchParams(new URLSearchParams(), { replace: true });
  const hasFilters = q.trim() !== '' || courseFilter !== '' || stateFilter !== 'all';
  const courseLabel = (assignment: ProfessorAssignmentListItem): string =>
    `${assignment.course.code} · ${assignment.course.title}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Assignments"
        subtitle="Create assignments per course and track every acknowledgement."
        actions={
          all.length > 0 ? (
            <Link to={paths.professorAssignmentNew} className={buttonClass('primary', 'md')}>
              New assignment
            </Link>
          ) : undefined
        }
      />

      {all.length === 0 ? (
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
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
        <>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-end">
              <div className="w-full sm:max-w-sm">
                <label
                  htmlFor="assignment-search"
                  className="mb-2 block text-sm font-medium text-ink"
                >
                  Search assignments
                </label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  />
                  <input
                    id="assignment-search"
                    type="search"
                    value={q}
                    maxLength={100}
                    placeholder="Title or course code"
                    onChange={(event) => updateParams({ q: event.target.value })}
                    className={cn(inputClass, 'pl-10 pr-10')}
                  />
                  {q ? (
                    <IconButton
                      label="Clear search"
                      className="absolute right-1 top-1/2 -translate-y-1/2"
                      onClick={() => updateParams({ q: '' })}
                    >
                      <X aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                    </IconButton>
                  ) : null}
                </div>
              </div>

              <Select
                id="assignments-course"
                label="Course"
                value={courseFilter}
                containerClassName="w-full sm:w-56"
                onChange={(event) => updateParams({ courseId: event.target.value })}
              >
                <option value="">All courses</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code} · {course.title}
                  </option>
                ))}
              </Select>
            </div>

            <nav aria-label="Filter assignments by state">
              <ul className="inline-flex flex-wrap gap-1 rounded-md border border-border bg-inset p-1">
                {STATE_FILTERS.map((value) => {
                  const active = value === stateFilter;
                  const count = all.filter((a) => value === 'all' || a.state === value).length;
                  return (
                    <li key={value}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateParams({ state: value })}
                        className={cn(
                          'touch-target inline-flex h-9 items-center gap-2 rounded-sm border px-3 text-sm font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-inset',
                          active
                            ? 'border-border bg-surface text-ink'
                            : 'border-transparent text-muted hover:text-ink',
                        )}
                      >
                        {STATE_LABEL[value]} <span className="text-muted tabular">{count}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
              <h2 className="font-display text-2xl font-medium text-ink">
                No assignments match these filters.
              </h2>
              <p className="mt-2 max-w-prose text-muted">
                Try a different title, course or state, or clear the filters to see every
                assignment.
              </p>
              {hasFilters ? (
                <div className="mt-4">
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="record-list">
              <div
                aria-hidden="true"
                className="register-heading hidden grid-cols-[minmax(0,1fr)_9rem_12rem_12rem_6rem_7rem] gap-4 px-6 py-3 lg:grid"
              >
                <span>Assignment</span>
                <span>Type</span>
                <span>Due date</span>
                <span>Completion</span>
                <span>State</span>
                <span className="text-right">Actions</span>
              </div>
              <ul className="divide-y divide-border">
                {visible.map((assignment) => (
                  <AssignmentRecord
                    key={assignment.id}
                    assignment={assignment}
                    courseLabel={courseLabel(assignment)}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
