import { ChevronLeft, ExternalLink, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { Button, buttonClass } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { inputClass, Select } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { Tabs, TabsContent } from '../../components/ui/Tabs';
import { useToast } from '../../context/ToastContext';
import { useDeleteAssignment, useProfessorAssignment } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState, pluralize } from '../../lib/format';
import type { ProfessorAssignmentDetail as Detail } from '../../lib/types';
import { paths } from '../../routes/paths';

type View = 'groups' | 'students';
type StudentStatusFilter = 'all' | Detail['byStudent'][number]['status'];

const panel = 'rounded-lg border border-border bg-surface';

const STUDENT_STATUS_KIND: Record<Detail['byStudent'][number]['status'], StatusKind> = {
  confirmed: 'confirmed',
  confirmed_late: 'confirmed_late',
  pending: 'pending',
  overdue: 'overdue',
};

const STUDENT_STATUS_LABEL: Record<StudentStatusFilter, string> = {
  all: 'All statuses',
  pending: 'Pending',
  overdue: 'Overdue',
  confirmed: 'Confirmed',
  confirmed_late: 'Confirmed late',
};

function SummaryStrip({ assignment }: { assignment: Detail }) {
  const { summary } = assignment;
  const cells: Array<{ label: string; value: string }> = [
    { label: 'Eligible', value: String(summary.eligibleCount) },
    { label: 'Acknowledged', value: String(summary.confirmedCount) },
    { label: 'Pending', value: String(summary.pendingCount) },
    { label: 'Late', value: String(summary.lateCount) },
  ];
  return (
    <section
      aria-label="Acknowledgement summary"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-6"
    >
      {cells.map((cell) => (
        <div key={cell.label} className="bg-surface p-4 sm:p-5">
          <p className="text-sm text-muted">{cell.label}</p>
          <p className="mt-1 font-display text-3xl font-medium text-ink tabular">{cell.value}</p>
        </div>
      ))}
      <div className="bg-surface p-4 sm:p-5">
        <p className="text-sm text-muted">Overdue</p>
        <p
          className={cn(
            'mt-1 font-display text-3xl font-medium tabular',
            summary.overduePendingCount > 0 ? 'text-danger-text' : 'text-ink',
          )}
        >
          {summary.overduePendingCount}
        </p>
      </div>
      <div className="col-span-2 bg-surface p-4 sm:col-span-1 sm:p-5">
        <p className="text-sm text-muted">Completion</p>
        {summary.eligibleCount === 0 ? (
          <p className="mt-2 text-sm text-ink">No eligible students</p>
        ) : (
          <>
            <p className="mt-1 font-display text-3xl font-medium text-ink tabular">
              {summary.completionPct}%
            </p>
            <ProgressBar
              className="mt-2"
              value={summary.completionPct}
              label={`${summary.confirmedCount} of ${summary.eligibleCount} acknowledged`}
            />
          </>
        )}
      </div>
    </section>
  );
}

function GroupsTable({ assignment }: { assignment: Detail }) {
  if (assignment.submissionType !== 'group') {
    return (
      <div className={`${panel} p-6`}>
        <p className="text-muted">
          This is an individual assignment, so each student acknowledges for themselves. Open the By
          student tab to see every acknowledgement.
        </p>
      </div>
    );
  }
  if (assignment.byGroup.length === 0) {
    return (
      <div className={`${panel} p-6`}>
        <p className="text-muted">No groups have been formed for this course yet.</p>
      </div>
    );
  }
  return (
    <div className="record-list">
      <div
        aria-hidden="true"
        className="register-heading hidden grid-cols-[minmax(0,1.2fr)_5rem_minmax(0,12rem)_minmax(0,1.2fr)_9rem] gap-4 px-6 py-3 lg:grid"
      >
        <span>Group and leader</span>
        <span>Members</span>
        <span>Progress</span>
        <span>Acknowledged by</span>
        <span>Status</span>
      </div>
      <ul className="divide-y divide-border">
        {assignment.byGroup.map((group) => (
          <li
            key={group.groupId}
            className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1.2fr)_5rem_minmax(0,12rem)_minmax(0,1.2fr)_9rem] lg:items-center lg:gap-4 lg:px-6"
          >
            <div className="min-w-0">
              <span className="text-sm text-muted lg:sr-only">Group</span>
              <p className="break-words text-sm font-medium text-ink" title={group.name}>
                {group.name}
              </p>
              <p className="break-words text-xs text-muted">Leader: {group.leaderName}</p>
            </div>
            <div className="flex items-baseline justify-between gap-4 lg:block">
              <span className="text-sm text-muted lg:sr-only">Members</span>
              <span className="text-sm text-ink tabular">{group.memberCount}</span>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm text-muted lg:sr-only">Progress</span>
              {group.status === 'none' || group.eligibleCount === 0 ? (
                <p className="text-sm text-muted">No eligible members</p>
              ) : (
                <>
                  <ProgressBar
                    value={group.completionPct}
                    label={`${group.confirmedCount} of ${group.eligibleCount} confirmed`}
                  />
                  <p className="text-sm text-muted tabular">
                    {group.confirmedCount} of {group.eligibleCount}
                  </p>
                </>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted lg:sr-only">Acknowledged by</span>
              {group.acknowledgedAt ? (
                <>
                  <span className="flex items-center gap-1.5 text-sm text-ink">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 shrink-0 rounded-full bg-primary"
                    />
                    <span className="font-medium">
                      {group.acknowledgedByName ?? group.leaderName}
                    </span>
                  </span>
                  <span className="text-xs text-muted tabular">
                    {formatDateTime(group.acknowledgedAt)}
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted">Not yet acknowledged</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-4 lg:justify-start">
              <span className="text-sm text-muted lg:sr-only">Status</span>
              <StatusBadge kind={group.status} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function statusRank(status: Detail['byStudent'][number]['status']): number {
  return status === 'overdue' || status === 'pending' ? 0 : 1;
}

function StudentsTable({ assignment }: { assignment: Detail }) {
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StudentStatusFilter>('all');

  const sorted = useMemo(
    () =>
      [...assignment.byStudent].sort((a, b) => {
        const rank = statusRank(a.status) - statusRank(b.status);
        if (rank !== 0) return rank;
        return a.fullName.localeCompare(b.fullName, 'en', { sensitivity: 'base' });
      }),
    [assignment.byStudent],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<StudentStatusFilter, number> = {
      all: sorted.length,
      pending: 0,
      overdue: 0,
      confirmed: 0,
      confirmed_late: 0,
    };
    for (const student of sorted) counts[student.status] += 1;
    return counts;
  }, [sorted]);

  if (assignment.byStudent.length === 0) {
    return (
      <div className={`${panel} p-6`}>
        <p className="text-muted">No students are enrolled in this course yet.</p>
      </div>
    );
  }

  const needle = filter.trim().toLowerCase();
  const visible = sorted.filter((student) => {
    if (statusFilter !== 'all' && student.status !== statusFilter) return false;
    if (!needle) return true;
    return [student.fullName, student.email, student.studentCode ?? '', student.groupName ?? '']
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });

  const clearFilters = (): void => {
    setFilter('');
    setStatusFilter('all');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="w-full sm:max-w-xs">
          <label htmlFor="student-filter" className="mb-2 block text-sm font-medium text-ink">
            Filter students
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              strokeWidth={1.5}
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <input
              id="student-filter"
              type="search"
              value={filter}
              placeholder="Name, email, ID or group"
              onChange={(event) => setFilter(event.target.value)}
              className={cn(inputClass, 'pl-10 pr-10')}
            />
            {filter ? (
              <IconButton
                label="Clear student filter"
                className="absolute right-1 top-1/2 -translate-y-1/2"
                onClick={() => setFilter('')}
              >
                <X aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
              </IconButton>
            ) : null}
          </div>
        </div>
        <Select
          id="student-status-filter"
          label="Submission status"
          value={statusFilter}
          containerClassName="w-full sm:w-56"
          onChange={(event) => setStatusFilter(event.target.value as StudentStatusFilter)}
        >
          {(Object.keys(STUDENT_STATUS_LABEL) as StudentStatusFilter[]).map((value) => (
            <option key={value} value={value}>
              {STUDENT_STATUS_LABEL[value]} ({statusCounts[value]})
            </option>
          ))}
        </Select>
      </div>

      {visible.length === 0 ? (
        <div className={`${panel} p-6`}>
          <p className="text-muted">No students match these filters.</p>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        </div>
      ) : (
        <div className="record-list">
          <div
            aria-hidden="true"
            className="register-heading hidden grid-cols-[minmax(0,1.5fr)_8rem_8rem_10rem_11rem] gap-4 px-6 py-3 lg:grid"
          >
            <span>Student</span>
            <span>Student ID</span>
            <span>Group</span>
            <span>Status</span>
            <span>Confirmed at</span>
          </div>
          <ul className="divide-y divide-border">
            {visible.map((student) => (
              <li
                key={student.id}
                className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1.5fr)_8rem_8rem_10rem_11rem] lg:items-center lg:gap-4 lg:px-6"
              >
                <div className="min-w-0">
                  <Link
                    to={paths.professorStudent(student.id)}
                    className="action-link break-words rounded-sm text-sm font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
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
                  <span className="text-sm text-muted lg:sr-only">Group</span>
                  <span className="break-words text-sm text-ink">
                    {student.groupName ?? 'No group'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 lg:justify-start">
                  <span className="text-sm text-muted lg:sr-only">Status</span>
                  <StatusBadge kind={STUDENT_STATUS_KIND[student.status]} />
                </div>
                <div className="flex items-baseline justify-between gap-4 lg:block">
                  <span className="text-sm text-muted lg:sr-only">Confirmed at</span>
                  <span className="text-sm text-ink tabular">
                    {student.confirmedAt ? formatDateTime(student.confirmedAt) : 'Not yet'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ProfessorAssignmentDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useProfessorAssignment(id);
  const deleteAssignment = useDeleteAssignment(id);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const assignment = query.data;
  useDocumentTitle(assignment?.title ?? 'Assignment');

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <SkeletonRows rows={1} label="Loading assignment" />
        <SkeletonRows rows={4} label="Loading assignment summary" />
        <SkeletonRows rows={5} label="Loading acknowledgements" />
      </div>
    );
  }

  if (query.isError) {
    const missing = isApiError(query.error) && query.error.status === 404;
    if (missing) {
      return (
        <section className={`${panel} p-6 sm:p-8`}>
          <h1 className="font-display text-3xl font-medium text-ink">
            This assignment is no longer available.
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            It may have been deleted. Head back to the list to pick another one.
          </p>
          <div className="mt-6">
            <Link to={paths.professorAssignments} className={buttonClass('primary', 'md')}>
              Back to assignments
            </Link>
          </div>
        </section>
      );
    }
    return (
      <ErrorState
        title="Couldn't load this assignment."
        description="Check your connection and try again."
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (!assignment) return null;

  const defaultView: View = assignment.submissionType === 'group' ? 'groups' : 'students';
  const viewParam = searchParams.get('view');
  const view: View = viewParam === 'students' || viewParam === 'groups' ? viewParam : defaultView;
  const setView = (next: string): void => {
    const params = new URLSearchParams(searchParams);
    if (next === 'students' && defaultView !== 'students') params.set('view', 'students');
    else if (next === 'groups' && defaultView !== 'groups') params.set('view', 'groups');
    else params.delete('view');
    setSearchParams(params);
  };
  const dueState = formatDueState(assignment.dueDate);
  const linkSafe = /^https:\/\//i.test(assignment.onedriveLink);

  const handleDelete = async (): Promise<void> => {
    setDeleteError(null);
    try {
      await deleteAssignment.mutateAsync();
      notify('Assignment deleted.');
      navigate(paths.professorAssignments, { replace: true });
    } catch (error) {
      if (isApiError(error) && error.status === 404) {
        notify('Assignment deleted.');
        navigate(paths.professorAssignments, { replace: true });
        return;
      }
      setDeleteError(
        isApiError(error)
          ? error.message
          : 'Something went wrong. Check your connection and try again.',
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Link
        to={paths.professorAssignments}
        className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
        Assignments
      </Link>

      <PageHeader
        title={assignment.title}
        subtitle={
          <>
            <span className="font-mono text-xs font-medium text-primary">
              {assignment.course.code}
            </span>{' '}
            · {assignment.course.title} · Due{' '}
            <span className="tabular">{formatDateTime(assignment.dueDate)}</span>,{' '}
            {dueState.toLowerCase()}.
          </>
        }
        actions={
          <>
            <Link
              to={paths.professorAssignmentEdit(assignment.id)}
              className={buttonClass('secondary', 'md')}
            >
              Edit assignment
            </Link>
            <Button
              variant="danger-ghost"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              Delete assignment
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SubmissionTypeBadge type={assignment.submissionType} />
        <StatusBadge kind={assignment.state} />
        <Link
          to={paths.professorCourse(assignment.course.id)}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          View course
        </Link>
      </div>

      <SummaryStrip assignment={assignment} />

      {assignment.summary.overduePendingCount > 0 ? (
        <Alert tone="danger">
          {assignment.summary.overduePendingCount === 1
            ? "1 student hasn't acknowledged and the due date has passed."
            : `${assignment.summary.overduePendingCount} students haven't acknowledged and the due date has passed.`}
        </Alert>
      ) : null}

      <section aria-label="Description and link" className="flex flex-col gap-4">
        <p className="prose-measure whitespace-pre-line text-base leading-relaxed text-ink">
          {assignment.description}
        </p>
        {linkSafe ? (
          <a
            href={assignment.onedriveLink}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass('ghost', 'sm', 'w-fit px-3')}
          >
            Open OneDrive link
            <ExternalLink aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </section>

      <Tabs
        value={view}
        onValueChange={setView}
        ariaLabel="Assignment progress views"
        items={[
          { value: 'groups', label: 'By group' },
          { value: 'students', label: 'By student' },
        ]}
      >
        <TabsContent value="groups">
          <GroupsTable assignment={assignment} />
        </TabsContent>
        <TabsContent value="students">
          <StudentsTable assignment={assignment} />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && !deleteAssignment.isPending) setDeleteOpen(false);
        }}
        title={`Delete "${assignment.title}"?`}
        description={
          assignment.totalAcknowledgementCount === 0
            ? "This removes the assignment. No acknowledgements have been recorded yet. Students will no longer see it. This can't be undone."
            : `This removes the assignment and its ${pluralize(assignment.totalAcknowledgementCount, 'recorded acknowledgement')}. Students will no longer see it. This can't be undone.`
        }
        cancelLabel="Keep assignment"
        confirmLabel="Delete assignment"
        loadingLabel="Deleting..."
        destructive
        loading={deleteAssignment.isPending}
        error={deleteError}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
