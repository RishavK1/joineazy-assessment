import { ChevronLeft, ExternalLink, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { Button, buttonClass } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { inputClass } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { Tabs, TabsContent } from '../../components/ui/Tabs';
import { useToast } from '../../context/ToastContext';
import { useAdminAssignment, useDeleteAssignment } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState, pluralize } from '../../lib/format';
import type { AdminAssignmentDetail as Detail } from '../../lib/types';
import { paths } from '../../routes/paths';

type View = 'groups' | 'students';

const panel = 'rounded-lg border border-border bg-surface';

const STUDENT_STATUS_KIND: Record<Detail['byStudent'][number]['status'], StatusKind> = {
  confirmed: 'confirmed',
  confirmed_late: 'confirmed_late',
  pending: 'pending',
  overdue: 'overdue',
};

function targetSummary(assignment: Detail): string {
  if (assignment.targetType === 'all') return 'All students';
  const names = assignment.targets.groups.map((group) => group.name);
  if (names.length === 0) return 'No groups assigned';
  return `${names.length} ${names.length === 1 ? 'group' : 'groups'}: ${names.join(', ')}`;
}

function SummaryStrip({ assignment }: { assignment: Detail }) {
  const { summary } = assignment;
  const cells: Array<{ label: string; value: string }> = [
    { label: 'Eligible', value: String(summary.eligibleCount) },
    { label: 'Confirmed', value: String(summary.confirmedCount) },
    { label: 'Pending', value: String(summary.pendingCount) },
    { label: 'Late', value: String(summary.lateCount) },
  ];
  return (
    <section
      aria-label="Confirmation summary"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-5"
    >
      {cells.map((cell) => (
        <div key={cell.label} className="bg-surface p-4 sm:p-6">
          <p className="text-sm text-muted">{cell.label}</p>
          <p className="mt-1 font-display text-3xl font-medium text-ink tabular">{cell.value}</p>
        </div>
      ))}
      <div className="col-span-2 bg-surface p-4 sm:col-span-1 sm:p-6">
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
              label={`${summary.confirmedCount} of ${summary.eligibleCount} confirmed`}
            />
          </>
        )}
      </div>
    </section>
  );
}

function GroupsTable({ assignment }: { assignment: Detail }) {
  if (assignment.byGroup.length === 0) {
    return (
      <div className={`${panel} p-6`}>
        <p className="text-muted">No groups exist yet.</p>
      </div>
    );
  }
  return (
    <div className="record-list">
      <div
        aria-hidden="true"
        className="register-heading hidden grid-cols-[minmax(0,1fr)_6rem_7rem_minmax(0,14rem)_11rem] gap-4 px-6 py-3 lg:grid"
      >
        <span>Group</span>
        <span>Members</span>
        <span>Confirmed</span>
        <span>Completion</span>
        <span>Status</span>
      </div>
      <ul className="divide-y divide-border">
        {assignment.byGroup.map((group) => (
          <li
            key={group.groupId}
            className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_6rem_7rem_minmax(0,14rem)_11rem] lg:items-center lg:gap-4 lg:px-6"
          >
            <div className="min-w-0">
              <span className="text-sm text-muted lg:sr-only">Group</span>
              <p className="break-words text-sm font-medium text-ink" title={group.name}>
                {group.name}
              </p>
            </div>
            <div className="flex items-baseline justify-between gap-4 lg:block">
              <span className="text-sm text-muted lg:sr-only">Members</span>
              <span className="text-sm text-ink tabular">{group.memberCount}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4 lg:block">
              <span className="text-sm text-muted lg:sr-only">Confirmed</span>
              <span className="text-sm text-ink tabular">{group.confirmedCount}</span>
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

  const sorted = useMemo(
    () =>
      [...assignment.byStudent].sort((a, b) => {
        const rank = statusRank(a.status) - statusRank(b.status);
        if (rank !== 0) return rank;
        return a.fullName.localeCompare(b.fullName, 'en', { sensitivity: 'base' });
      }),
    [assignment.byStudent],
  );

  if (assignment.byStudent.length === 0) {
    return (
      <div className={`${panel} p-6`}>
        <p className="text-muted">No students are eligible for this assignment yet.</p>
      </div>
    );
  }

  const needle = filter.trim().toLowerCase();
  const visible = needle
    ? sorted.filter((student) =>
        [student.fullName, student.email, student.studentCode ?? '', student.groupName ?? '']
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : sorted;

  return (
    <div className="flex flex-col gap-4">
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
            placeholder="Name, email or student ID"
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

      {visible.length === 0 ? (
        <div className={`${panel} p-6`}>
          <p className="text-muted">No students match this filter.</p>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={() => setFilter('')}>
              Clear filter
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
                    to={paths.adminStudent(student.id)}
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

export function AdminAssignmentDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useAdminAssignment(id);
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
        <SkeletonRows rows={5} label="Loading confirmations" />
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
            <Link to={paths.adminAssignments} className={buttonClass('primary', 'md')}>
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

  const view: View = searchParams.get('view') === 'students' ? 'students' : 'groups';
  const setView = (next: string): void => {
    const params = new URLSearchParams(searchParams);
    if (next === 'students') params.set('view', 'students');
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
      navigate(paths.adminAssignments, { replace: true });
    } catch (error) {
      if (isApiError(error) && error.status === 404) {
        notify('Assignment deleted.');
        navigate(paths.adminAssignments, { replace: true });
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
        to={paths.adminAssignments}
        className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
        Assignments
      </Link>

      <PageHeader
        title={assignment.title}
        subtitle={
          <>
            Due <span className="tabular">{formatDateTime(assignment.dueDate)}</span>,{' '}
            {dueState.toLowerCase()}. {targetSummary(assignment)}.
          </>
        }
        actions={
          <>
            <Link
              to={paths.adminAssignmentEdit(assignment.id)}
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

      <SummaryStrip assignment={assignment} />

      {assignment.summary.overduePendingCount > 0 ? (
        <Alert tone="danger">
          {assignment.summary.overduePendingCount === 1
            ? "1 student hasn't confirmed and the due date has passed."
            : `${assignment.summary.overduePendingCount} students haven't confirmed and the due date has passed.`}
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
        description={`This removes the assignment and its ${pluralize(assignment.totalConfirmationCount, 'recorded confirmation')}. Students will no longer see it. This can't be undone.`}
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
