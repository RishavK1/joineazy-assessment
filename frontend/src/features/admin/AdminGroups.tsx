import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useAdminGroups } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../lib/cn';
import { pluralize } from '../../lib/format';
import type { AdminGroupListItem } from '../../lib/types';

function GroupRecord({
  group,
  expanded,
  onToggle,
}: {
  group: AdminGroupListItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const membersId = `group-members-${group.id}`;
  return (
    <li>
      <div className="register-row grid grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1.3fr)_11rem_6rem_minmax(0,13rem)_8rem] lg:items-center lg:gap-4 lg:px-6">
        <div className="min-w-0">
          <p className="break-words text-base font-medium text-ink" title={group.name}>
            {group.name}
          </p>
          <p className="mt-1 text-sm text-muted">Owner: {group.ownerName}</p>
        </div>

        <div className="flex items-center justify-between gap-4 lg:justify-start">
          <span className="text-sm text-muted lg:sr-only">Members</span>
          <div className="flex items-center gap-3">
            <span className="text-sm text-ink tabular">
              {pluralize(group.memberCount, 'member')}
            </span>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={membersId}
              onClick={onToggle}
              className="touch-target inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary transition-colors duration-120 hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {expanded ? 'Hide' : 'Show'}
              <ChevronDown
                aria-hidden="true"
                strokeWidth={1.5}
                className={cn('h-4 w-4', expanded ? 'chevron-open' : 'chevron-closed')}
              />
              <span className="sr-only"> members of {group.name}</span>
            </button>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-4 lg:block">
          <span className="text-sm text-muted lg:sr-only">Assignments</span>
          <span className="text-sm text-ink tabular">{group.targetedAssignmentCount}</span>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted lg:sr-only">Progress</span>
          {group.expectedConfirmations === 0 ? (
            <p className="text-sm text-muted">No assignments yet</p>
          ) : (
            <>
              <ProgressBar
                value={group.completionPct}
                label={`${group.confirmedCount} of ${group.expectedConfirmations} confirmed`}
              />
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted tabular">
                <span>
                  {group.confirmedCount} of {group.expectedConfirmations}
                </span>
                <span className="font-medium text-ink">{group.completionPct}%</span>
              </p>
            </>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-4 lg:block">
          <span className="text-sm text-muted lg:sr-only">Pending</span>
          <p className="text-sm tabular">
            <span className={group.pendingCount > 0 ? 'font-medium text-ink' : 'text-muted'}>
              {group.pendingCount} pending
            </span>
            {group.overduePendingCount > 0 ? (
              <span className="block font-medium text-danger-text">
                {group.overduePendingCount} overdue
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {expanded ? (
        <div id={membersId} className="border-t border-border bg-inset/60 px-4 py-3 lg:px-6">
          {group.members.length === 0 ? (
            <p className="text-sm text-muted">No members in this group.</p>
          ) : (
            <ul className="divide-y divide-border">
              {group.members.map((member) => (
                <li
                  key={member.id}
                  className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,1.2fr)_9rem_minmax(0,1.4fr)] sm:items-center sm:gap-4"
                >
                  <span className="break-words text-sm font-medium text-ink">
                    {member.fullName}
                  </span>
                  <span className="font-mono text-[13px] text-ink tabular">
                    {member.studentCode ?? 'Not set'}
                  </span>
                  <span className="break-all text-sm text-muted">{member.email}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function AdminGroups() {
  useDocumentTitle('Groups');
  const query = useAdminGroups();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string): void => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Groups"
          subtitle="Overall confirmation progress for every student group."
        />
        <SkeletonRows rows={5} label="Loading groups" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Groups"
          subtitle="Overall confirmation progress for every student group."
        />
        <ErrorState
          title="Couldn't load groups."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const groups = query.data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Groups"
        subtitle="Overall confirmation progress for every student group."
      />
      {groups.length === 0 ? (
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl font-medium text-ink">No groups yet.</h2>
          <p className="mt-2 max-w-prose text-muted">
            Students create groups from their My group page. Groups appear here as soon as one is
            created.
          </p>
        </section>
      ) : (
        <div className="record-list">
          <div
            aria-hidden="true"
            className="register-heading hidden grid-cols-[minmax(0,1.3fr)_11rem_6rem_minmax(0,13rem)_8rem] gap-4 px-6 py-3 lg:grid"
          >
            <span>Group and owner</span>
            <span>Members</span>
            <span>Assignments</span>
            <span>Completion</span>
            <span>Pending</span>
          </div>
          <ul className="divide-y divide-border">
            {groups.map((group) => (
              <GroupRecord
                key={group.id}
                group={group}
                expanded={expanded.has(group.id)}
                onToggle={() => toggle(group.id)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
