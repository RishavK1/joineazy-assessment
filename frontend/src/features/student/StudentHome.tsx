import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { RollCountStrip } from '../../components/ui/RollStrip';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { StatusBadge, type StatusKind } from '../../components/ui/Badge';
import { ErrorState } from '../../components/ui/ErrorState';
import { buttonClass } from '../../components/ui/Button';
import { useGroupMe, useStudentAssignments } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../lib/cn';
import { formatDateTime, formatDueState, formatOverdueBy } from '../../lib/format';
import type { StudentAssignmentListItem, StudentAssignmentsResponse } from '../../lib/types';
import { paths } from '../../routes/paths';

type Filter = 'all' | 'pending' | 'submitted' | 'overdue';
const FILTERS: Filter[] = ['all', 'pending', 'submitted', 'overdue'];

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

const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  pending: 'Pending',
  submitted: 'Submitted',
  overdue: 'Overdue',
};

const EMPTY_FILTER_COPY: Record<Exclude<Filter, 'all'>, string> = {
  pending: 'No pending assignments.',
  submitted: 'No submitted assignments.',
  overdue: 'No overdue assignments.',
};

function SummaryBand({ summary }: { summary: StudentAssignmentsResponse['summary'] }) {
  const pct = (count: number): string =>
    summary.total === 0 ? '0%' : `${(count / summary.total) * 100}%`;
  const segments = [
    { key: 'submitted', count: summary.submitted, className: 'bg-primary' },
    { key: 'submittedLate', count: summary.submittedLate, className: 'bg-warning-text' },
    { key: 'overdue', count: summary.overdue, className: 'bg-danger-text' },
  ];
  const legend = [
    { label: 'Submitted', count: summary.submitted, swatch: 'border-primary bg-primary' },
    {
      label: 'Submitted late',
      count: summary.submittedLate,
      swatch: 'border-warning-text bg-warning-text',
    },
    { label: 'Pending', count: summary.pending, swatch: 'border-border-strong bg-inset' },
    { label: 'Overdue', count: summary.overdue, swatch: 'border-danger-text bg-danger-text' },
  ];
  const label = `This term: ${summary.submitted} submitted, ${summary.submittedLate} submitted late, ${summary.pending} pending, ${summary.overdue} overdue, out of ${summary.total} assignments.`;

  return (
    <section
      aria-label="This term"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">This term</h2>
          <p className="text-sm text-muted tabular">
            {summary.total === 0
              ? 'No assignments yet'
              : `${summary.submitted + summary.submittedLate} of ${summary.total} submitted`}
          </p>
        </div>
        <div
          role="img"
          aria-label={label}
          className="flex h-3 w-full overflow-hidden rounded-full border border-border-strong/40 bg-inset"
        >
          {summary.total > 0
            ? segments.map((segment) =>
                segment.count > 0 ? (
                  <span
                    key={segment.key}
                    aria-hidden="true"
                    className={segment.className}
                    style={{ width: pct(segment.count) }}
                  />
                ) : null,
              )
            : null}
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('h-3 w-3 rounded-sm border', item.swatch)} />
              <span className="text-muted">{item.label}</span>
              <span className="font-medium text-ink tabular">{item.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function NextDueBlock({
  item,
  groupName,
}: {
  item: StudentAssignmentListItem;
  groupName: string | undefined;
}) {
  const targetLine =
    item.targetType === 'groups'
      ? groupName
        ? `For group ${groupName}`
        : 'For your group'
      : 'For all students';
  return (
    <section
      aria-labelledby="next-due-title"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-primary">{formatDueState(item.dueDate)}</p>
        <p className="text-sm text-muted">{targetLine}</p>
      </div>
      <h2
        id="next-due-title"
        className="mt-2 break-words font-display text-3xl font-medium text-ink"
      >
        <Link
          to={paths.assignment(item.id)}
          className="action-link rounded-sm transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {item.title}
        </Link>
      </h2>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {item.groupProgress ? (
            <>
              <RollCountStrip
                confirmed={item.groupProgress.confirmed}
                expected={item.groupProgress.expected}
                size="sm"
              />
              <span className="text-sm text-muted tabular">
                {item.groupProgress.confirmed} of {item.groupProgress.expected} in your group
                confirmed
              </span>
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

function AssignmentRecord({ item }: { item: StudentAssignmentListItem }) {
  const dueRelative = item.isOverdue ? formatOverdueBy(item.dueDate) : formatDueState(item.dueDate);
  const groupText = item.groupProgress
    ? `${item.groupProgress.confirmed} of ${item.groupProgress.expected}`
    : 'No group';
  return (
    <li className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_14rem_9rem_10rem] lg:items-center lg:gap-4 lg:px-6">
      <div className="min-w-0">
        <Link
          to={paths.assignment(item.id)}
          title={item.title}
          className="action-link block break-words rounded-sm text-base font-medium text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {item.title}
        </Link>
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
      <div className="flex items-center justify-between gap-4 lg:justify-start">
        <span className="text-sm text-muted lg:sr-only">Group</span>
        {item.groupProgress ? (
          <div className="flex items-center gap-2">
            <RollCountStrip
              confirmed={item.groupProgress.confirmed}
              expected={item.groupProgress.expected}
              size="sm"
              max={8}
            />
            <span className="text-sm text-muted tabular">{groupText}</span>
          </div>
        ) : (
          <span className="text-sm text-muted">No group</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 lg:justify-end">
        <span className="text-sm text-muted lg:sr-only">Your status</span>
        <StatusBadge kind={statusOf(item)} />
      </div>
    </li>
  );
}

export function StudentHome() {
  useDocumentTitle('Overview');
  const [searchParams] = useSearchParams();
  const filter = parseFilter(searchParams.get('status'));
  const assignmentsQuery = useStudentAssignments();
  const groupQuery = useGroupMe();

  if (assignmentsQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your assignments" />
        <SkeletonRows rows={2} label="Loading your term summary" />
        <SkeletonRows rows={5} label="Loading your assignments" />
      </div>
    );
  }

  if (assignmentsQuery.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your assignments" />
        <ErrorState
          title="Couldn't load your assignments."
          description="Check your connection and try again."
          onRetry={() => void assignmentsQuery.refetch()}
        />
      </div>
    );
  }

  const { assignments, hiddenCount, summary } = assignmentsQuery.data;
  const counts = filterCounts(summary);
  const visible = assignments.filter((item) => matchesFilter(item, filter));
  const nextDue = assignments.find(
    (item) => item.myStatus === 'pending' && !item.isOverdue && item.state === 'active',
  );
  const group = groupQuery.data ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Your assignments" />

      {summary.total > 0 ? <SummaryBand summary={summary} /> : null}

      {nextDue ? <NextDueBlock item={nextDue} groupName={group?.name} /> : null}

      {hiddenCount > 0 && groupQuery.isSuccess && group === null ? (
        <p className="rounded-md border border-border-strong/50 bg-inset p-4 text-sm text-ink">
          Some assignments are for specific groups. Join or create a group to see those.{' '}
          <Link
            to={paths.group}
            className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Go to My group
          </Link>
          .
        </p>
      ) : null}

      {summary.total === 0 ? (
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl font-medium text-ink">No assignments yet.</h2>
          <p className="mt-2 max-w-prose text-muted">
            Your professor hasn&apos;t posted anything for you or your group.
          </p>
          {hiddenCount > 0 && groupQuery.isSuccess && group === null ? (
            <p className="mt-2 max-w-prose text-muted">
              Group assignments will appear here once you are in a group.{' '}
              <Link
                to={paths.group}
                className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Go to My group
              </Link>
            </p>
          ) : null}
        </section>
      ) : (
        <section aria-labelledby="all-assignments-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="all-assignments-heading" className="font-display text-2xl font-medium text-ink">
              All assignments
            </h2>
            <nav aria-label="Filter assignments by status">
              <ul className="flex flex-wrap gap-1 rounded-md border border-border bg-inset p-1">
                {FILTERS.map((value) => {
                  const active = value === filter;
                  const to = value === 'all' ? paths.app : `${paths.app}?status=${value}`;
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
          </div>

          {visible.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
              <h3 className="font-display text-2xl font-medium text-ink">
                {filter === 'all' ? 'No assignments yet.' : EMPTY_FILTER_COPY[filter]}
              </h3>
              {filter !== 'all' ? (
                <p className="mt-2 text-muted">
                  <Link
                    to={paths.app}
                    className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    Show all
                  </Link>
                </p>
              ) : null}
            </div>
          ) : (
            <div className="record-list">
              <div
                aria-hidden="true"
                className="register-heading hidden grid-cols-[minmax(0,1fr)_14rem_9rem_10rem] gap-4 px-6 py-3 lg:grid"
              >
                <span>Assignment</span>
                <span>Due date</span>
                <span>Group progress</span>
                <span className="text-right">Your status</span>
              </div>
              <ul className="divide-y divide-border">
                {visible.map((item) => (
                  <AssignmentRecord key={item.id} item={item} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
