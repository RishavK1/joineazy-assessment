import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { inputClass, Select } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonTable } from '../../components/ui/Skeleton';
import { useProfessorCourses, useProfessorStudents } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../lib/cn';
import type { ProfessorStudentListItem, StudentListStatus } from '../../lib/types';
import { pluralize } from '../../lib/format';
import { paths } from '../../routes/paths';

const PAGE_SIZE = 20;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: StudentListStatus[] = ['complete', 'in_progress', 'not_started', 'no_assignments'];

function parseStatus(value: string | null): StudentListStatus | '' {
  return value && (STATUSES as string[]).includes(value) ? (value as StudentListStatus) : '';
}

function parseCourseId(value: string | null): string {
  if (!value) return '';
  return UUID_PATTERN.test(value) ? value : '';
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function StudentRecord({ student }: { student: ProfessorStudentListItem }) {
  return (
    <li className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1.5fr)_8rem_7rem_minmax(0,14rem)_10rem] lg:items-center lg:gap-4 lg:px-6">
      <div className="min-w-0">
        <Link
          to={paths.professorStudent(student.id)}
          className="action-link break-words rounded-sm text-base font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {student.fullName}
        </Link>
        <p className="break-all text-sm text-muted">{student.email}</p>
      </div>
      <div className="flex items-baseline justify-between gap-4 lg:block">
        <span className="text-sm text-muted lg:sr-only">Student ID</span>
        <span className="font-mono text-[13px] text-ink tabular">
          {student.studentCode ?? 'Not set'}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-4 lg:block">
        <span className="text-sm text-muted lg:sr-only">Courses</span>
        <span className="text-sm text-ink tabular">{pluralize(student.courseCount, 'course')}</span>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-muted lg:sr-only">Progress</span>
        {student.eligibleCount === 0 ? (
          <p className="text-sm text-muted">No assignments</p>
        ) : (
          <>
            <ProgressBar
              value={student.completionPct}
              label={`${student.confirmedCount} of ${student.eligibleCount} acknowledged`}
            />
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted tabular">
              <span>
                {student.confirmedCount} of {student.eligibleCount}
              </span>
              <span className="font-medium text-ink">{student.completionPct}%</span>
            </p>
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 lg:justify-start">
        <span className="text-sm text-muted lg:sr-only">Status</span>
        <StatusBadge kind={student.status} />
      </div>
    </li>
  );
}

export function ProfessorStudents() {
  useDocumentTitle('Students');
  const [searchParams, setSearchParams] = useSearchParams();
  // react-router snapshots searchParams inside setSearchParams, so a delayed
  // callback (the search debounce) must read the latest params through a ref.
  const searchParamsRef = useRef(searchParams);
  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);
  const q = (searchParams.get('q') ?? '').trim();
  const courseId = parseCourseId(searchParams.get('courseId'));
  const status = parseStatus(searchParams.get('status'));
  const page = parsePage(searchParams.get('page'));

  const [searchText, setSearchText] = useState(q);
  useEffect(() => {
    setSearchText(q);
  }, [q]);

  const coursesQuery = useProfessorCourses();
  const query = useProfessorStudents({
    search: q || undefined,
    courseId: courseId || undefined,
    status: status || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const updateParams = (
    next: { q?: string; courseId?: string; status?: string; page?: number },
    replace: boolean,
  ): void => {
    const params = new URLSearchParams(searchParamsRef.current);
    const write = (key: string, value: string | undefined): void => {
      if (value === undefined) return;
      if (value === '') params.delete(key);
      else params.set(key, value);
    };
    write('q', next.q);
    write('courseId', next.courseId);
    write('status', next.status);
    if (next.page !== undefined) write('page', next.page <= 1 ? '' : String(next.page));
    setSearchParams(params, { replace });
  };

  // Debounced search: typing updates the URL after a short pause.
  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      updateParams({ q: trimmed, page: 1 }, true);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText, q]);

  const hasFilters = q !== '' || courseId !== '' || status !== '';
  const clearFilters = (): void => {
    setSearchText('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const courses = coursesQuery.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Students"
        subtitle="Acknowledgement progress for students enrolled in the courses you teach."
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="w-full lg:max-w-sm">
          <label htmlFor="students-search" className="mb-2 block text-sm font-medium text-ink">
            Search students
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              strokeWidth={1.5}
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <input
              id="students-search"
              type="search"
              value={searchText}
              maxLength={100}
              placeholder="Name, email or student ID"
              onChange={(event) => setSearchText(event.target.value)}
              className={cn(inputClass, 'pl-10 pr-10')}
            />
            {searchText ? (
              <IconButton
                label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2"
                onClick={() => {
                  setSearchText('');
                  updateParams({ q: '', page: 1 }, true);
                }}
              >
                <X aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
              </IconButton>
            ) : null}
          </div>
        </div>

        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:w-auto lg:grid-cols-2">
          <Select
            id="students-course"
            label="Course"
            value={courseId}
            containerClassName="sm:w-60"
            onChange={(event) => updateParams({ courseId: event.target.value, page: 1 }, true)}
          >
            <option value="">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} · {course.title}
              </option>
            ))}
          </Select>
          <Select
            id="students-status"
            label="Status"
            value={status}
            containerClassName="sm:w-48"
            onChange={(event) => updateParams({ status: event.target.value, page: 1 }, true)}
          >
            <option value="">All statuses</option>
            <option value="complete">Complete</option>
            <option value="in_progress">In progress</option>
            <option value="not_started">Not started</option>
            <option value="no_assignments">No assignments</option>
          </Select>
        </div>
      </div>

      {query.isPending ? (
        <SkeletonTable rows={7} label="Loading students" />
      ) : query.isError ? (
        <ErrorState
          title="Couldn't load students."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 && page > 1 && query.data.meta.total > 0 ? (
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl font-medium text-ink">
            Page {page} is past the end of the list.
          </h2>
          <p className="mt-2 max-w-prose text-muted">
            The {hasFilters ? 'filtered list has' : 'list has'}{' '}
            {pluralize(query.data.meta.totalPages, 'page')}. Go to the first page to see students.
          </p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => updateParams({ page: 1 }, true)}>
              Go to first page
            </Button>
          </div>
        </section>
      ) : query.data.data.length === 0 ? (
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl font-medium text-ink">
            {hasFilters
              ? 'No students match these filters.'
              : 'No students are enrolled in your courses yet.'}
          </h2>
          <p className="mt-2 max-w-prose text-muted">
            {hasFilters
              ? 'Try a different search or filter, or clear them to see every student.'
              : 'Students appear here once they are enrolled in a course you teach.'}
          </p>
          {hasFilters ? (
            <div className="mt-4">
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          ) : null}
        </section>
      ) : (
        <>
          <div className="record-list">
            <div
              aria-hidden="true"
              className="register-heading hidden grid-cols-[minmax(0,1.5fr)_8rem_7rem_minmax(0,14rem)_10rem] gap-4 px-6 py-3 lg:grid"
            >
              <span>Student</span>
              <span>Student ID</span>
              <span>Courses</span>
              <span>Completion</span>
              <span>Status</span>
            </div>
            <ul className="divide-y divide-border">
              {query.data.data.map((student) => (
                <StudentRecord key={student.id} student={student} />
              ))}
            </ul>
          </div>
          <Pagination
            page={query.data.meta.page}
            totalPages={query.data.meta.totalPages}
            total={query.data.meta.total}
            limit={query.data.meta.limit}
            onPageChange={(nextPage) => {
              updateParams({ page: nextPage }, true);
              window.scrollTo({ top: 0 });
            }}
          />
        </>
      )}
    </div>
  );
}
