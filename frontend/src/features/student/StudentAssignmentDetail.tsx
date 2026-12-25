import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronLeft, ExternalLink, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { StatusBadge } from '../../components/ui/Badge';
import { Button, buttonClass } from '../../components/ui/Button';
import { CopyButton } from '../../components/ui/CopyButton';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { RollStrip } from '../../components/ui/RollStrip';
import { Stamp } from '../../components/ui/Stamp';
import { SubmissionTypeBadge } from '../../components/ui/SubmissionTypeBadge';
import { useToast } from '../../context/ToastContext';
import { queryKeys, useStudentAssignment } from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import {
  formatDateTime,
  formatDueState,
  formatOverdueBy,
  formatWeekdayTime,
} from '../../lib/format';
import type { ConfirmSubmissionResponse, StudentAssignmentDetail as Detail } from '../../lib/types';
import { paths } from '../../routes/paths';
import { ConfirmSubmissionDialog } from './ConfirmSubmissionDialog';

function BackLink({ course }: { course?: Detail['course'] }) {
  return (
    <Link
      to={course ? paths.studentCourse(course.id) : paths.app}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      {course ? `Back to ${course.code}` : 'Your courses'}
    </Link>
  );
}

function LoadingState() {
  return (
    <div role="status" aria-label="Loading assignment" className="flex flex-col gap-6">
      <span className="sr-only">Loading assignment</span>
      <Skeleton className="h-4 w-28" />
      <div className="flex items-start justify-between gap-6">
        <div className="flex w-full flex-col gap-3">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <Skeleton className="h-24 w-24 rounded-full" />
      </div>
      <Skeleton className="h-24 w-full max-w-xl" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function duePhrase(assignment: Detail): { text: string; danger: boolean } {
  if (assignment.myStatus !== 'pending') {
    return { text: formatDueState(assignment.dueDate).toLowerCase(), danger: false };
  }
  if (assignment.isOverdue) return { text: formatOverdueBy(assignment.dueDate), danger: true };
  const state = formatDueState(assignment.dueDate);
  return {
    text: state.startsWith('Due in') ? state.slice(4).toLowerCase() : 'due now',
    danger: false,
  };
}

function GroupRollPanel({ group }: { group: NonNullable<Detail['group']> }) {
  const ackAt = group.acknowledgedAt;
  return (
    <section
      aria-labelledby="group-roll-heading"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="group-roll-heading"
            className="break-words font-display text-2xl font-medium text-ink"
          >
            Your group: {group.name}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Leader: <span className="font-medium text-ink">{group.leaderName}</span>
            {group.isLeader ? ' (you)' : ''}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
          <Users aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5" />
          {group.expected === 1 ? '1 member' : `${group.expected} members`}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <RollStrip members={group.members} />
        <p className="text-sm font-medium text-ink tabular">
          {group.confirmed} of {group.expected} confirmed
        </p>
      </div>

      {group.acknowledged && ackAt ? (
        <Alert tone="success" className="mt-4">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <CheckCircle2 aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
            <span>
              Acknowledged for the whole group by{' '}
              <strong className="font-semibold">
                {group.acknowledgedByName ?? group.leaderName}
              </strong>{' '}
              on {formatDateTime(ackAt)}.
            </span>
          </span>
        </Alert>
      ) : (
        <p className="mt-4 rounded-md border border-border-strong/50 bg-inset p-3 text-sm text-ink">
          Not yet acknowledged.{' '}
          {group.isLeader
            ? 'As group leader, your acknowledgement confirms this submission for every member.'
            : `Only ${group.leaderName} (group leader) can acknowledge this assignment for your group.`}
        </p>
      )}

      <ul className="mt-4 divide-y divide-border border-t border-border">
        {group.members.map((member) => (
          <li
            key={member.id}
            className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-words text-sm font-medium text-ink">{member.fullName}</span>
              {member.isLeader ? (
                <span className="rounded-sm border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
                  Group leader
                </span>
              ) : null}
              {member.isYou ? (
                <span className="rounded-sm bg-primary-tint px-2 py-1 text-xs font-medium leading-none text-primary">
                  You
                </span>
              ) : null}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {member.confirmed ? (
                <StatusBadge kind={member.timeliness === 'late' ? 'confirmed_late' : 'confirmed'} />
              ) : (
                <StatusBadge kind="pending" />
              )}
              {member.confirmed && member.confirmedAt ? (
                <span className="text-sm text-muted tabular">
                  {formatWeekdayTime(member.confirmedAt)}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function isHttpsLink(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function StudentAssignmentDetail() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const query = useStudentAssignment(id);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const assignment = query.data;
  useDocumentTitle(assignment?.title ?? 'Assignment');

  if (query.isPending) return <LoadingState />;

  if (query.isError) {
    const unavailable = isApiError(query.error) && [403, 404].includes(query.error.status);
    if (unavailable) {
      return (
        <div className="flex flex-col gap-6">
          <BackLink />
          <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h1 className="font-display text-3xl font-medium text-ink">
              This assignment isn&apos;t available to you.
            </h1>
            <p className="mt-2 max-w-prose text-muted">
              It may have been removed, or it may belong to a course you aren&apos;t enrolled in.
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
    return (
      <div className="flex flex-col gap-6">
        <BackLink />
        <ErrorState
          title="Couldn't load this assignment."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  if (!assignment) return null;

  const due = duePhrase(assignment);
  const isGroup = assignment.submissionType === 'group';
  const confirmed = assignment.myStatus !== 'pending' && assignment.confirmedAt !== null;
  const timeliness = assignment.myStatus === 'submitted_late' ? 'late' : 'on_time';
  const showDecisionZone = assignment.myStatus === 'pending';
  const linkSafe = isHttpsLink(assignment.onedriveLink);
  const group = assignment.group;

  const handleConfirmed = (submission: ConfirmSubmissionResponse['submission']): void => {
    setDialogOpen(false);
    setJustConfirmed(true);
    notify(
      submission.submissionType === 'group'
        ? 'Group submission acknowledged'
        : 'Submission confirmed',
    );
    queryClient.setQueryData<{ assignment: Detail }>(queryKeys.studentAssignment(id), (old) => {
      if (!old) return old;
      const current = old.assignment;
      let nextGroup = current.group;
      if (current.group && submission.submissionType === 'group') {
        const affected = new Set(submission.affectedStudentIds);
        nextGroup = {
          ...current.group,
          acknowledged: true,
          acknowledgedAt: submission.confirmedAt,
          acknowledgedBy: current.group.leaderId,
          acknowledgedByName: current.group.leaderName,
          confirmed: current.group.expected,
          members: current.group.members.map((member) =>
            affected.has(member.id)
              ? {
                  ...member,
                  confirmed: true,
                  confirmedAt: submission.confirmedAt,
                  timeliness: submission.timeliness,
                }
              : member,
          ),
        };
      }
      return {
        assignment: {
          ...current,
          myStatus: submission.timeliness === 'late' ? 'submitted_late' : 'submitted',
          confirmedAt: submission.confirmedAt,
          isOverdue: false,
          canAcknowledge: false,
          acknowledgeBlockedReason: null,
          group: nextGroup,
        },
      };
    });
  };

  const blocked = assignment.acknowledgeBlockedReason;

  return (
    <div className="flex flex-col gap-6">
      <BackLink course={assignment.course} />

      <header className="flex flex-col items-start justify-between gap-6 sm:flex-row">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={paths.studentCourse(assignment.course.id)}
              className="rounded-sm font-mono text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {assignment.course.code}
            </Link>
            <span className="text-xs text-muted">· {assignment.course.title}</span>
            <SubmissionTypeBadge type={assignment.submissionType} />
          </div>
          <h1 className="mt-2 break-words font-display text-3xl font-medium text-ink sm:text-4xl">
            {assignment.title}
          </h1>
          <p className="mt-3 text-sm text-muted">
            Due <span className="text-ink tabular">{formatDateTime(assignment.dueDate)}</span>,{' '}
            <span className={due.danger ? 'font-medium text-danger-text tabular' : 'tabular'}>
              {due.text}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted">Professor {assignment.course.professorName}</p>
          {confirmed && assignment.confirmedAt ? (
            <p className="mt-1 text-sm text-muted">
              {group && isGroup ? (
                <>
                  Acknowledged for {group.name} by{' '}
                  <span className="text-ink">{group.acknowledgedByName ?? group.leaderName}</span>{' '}
                  on{' '}
                  <span className="text-ink tabular">{formatDateTime(assignment.confirmedAt)}</span>
                  .
                </>
              ) : (
                <>
                  You confirmed on{' '}
                  <span className="text-ink tabular">{formatDateTime(assignment.confirmedAt)}</span>
                  .
                </>
              )}
              {timeliness === 'late'
                ? isGroup
                  ? ' It was recorded after the due date.'
                  : ' It was recorded after the due date.'
                : ''}
            </p>
          ) : null}
        </div>
        {confirmed && assignment.confirmedAt ? (
          <Stamp
            confirmedAt={assignment.confirmedAt}
            timeliness={timeliness}
            animate={justConfirmed}
            className="self-start"
          />
        ) : null}
      </header>

      <section aria-label="Description" className="prose-measure">
        <p className="whitespace-pre-line text-base leading-relaxed text-ink">
          {assignment.description}
        </p>
      </section>

      <div
        className={`grid grid-cols-1 items-start gap-6 ${group && isGroup ? 'lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]' : ''}`}
      >
        <div className="flex min-w-0 flex-col gap-6">
          <section
            aria-labelledby="submission-link-heading"
            className="rounded-lg border border-border bg-surface p-4 sm:p-6"
          >
            <h2 id="submission-link-heading" className="font-display text-2xl font-medium text-ink">
              Submission link
            </h2>
            <p className="mt-2 max-w-prose text-muted">
              Upload your file to the OneDrive folder first, then acknowledge the submission in
              JASS.
              {isGroup ? ' For group work, only the group leader acknowledges for the group.' : ''}
            </p>
            <div className="mt-4 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              {linkSafe ? (
                <a
                  href={assignment.onedriveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass('secondary', 'md')}
                >
                  Open OneDrive folder
                  <ExternalLink aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
              <CopyButton value={assignment.onedriveLink} what="OneDrive link" />
            </div>
            <p className="mt-3 break-all text-sm text-subtle">{assignment.onedriveLink}</p>
          </section>

          {showDecisionZone ? (
            <section
              aria-labelledby="confirm-heading"
              className="rounded-lg border border-border bg-surface p-4 sm:p-6"
            >
              <h2 id="confirm-heading" className="font-display text-2xl font-medium text-ink">
                {isGroup
                  ? 'Ready to acknowledge for your group?'
                  : 'Uploaded your work to OneDrive?'}
              </h2>

              {isGroup && group ? (
                <p className="mt-2 max-w-prose text-muted">
                  {group.isLeader
                    ? `You are the leader of ${group.name}. Acknowledging confirms this submission for every member of your group, and your professor sees it as submitted for all of you.`
                    : `${group.leaderName} is the leader of ${group.name}. Only the group leader can acknowledge this group assignment. Once they acknowledge, it shows as submitted for all members.`}
                </p>
              ) : (
                <p className="mt-2 max-w-prose text-muted">
                  Confirm so your professor can see it. Your confirmation is recorded against your
                  name.
                </p>
              )}

              {isGroup && group && !group.isLeader ? (
                <Alert tone="info" title="Only the group leader can acknowledge" className="mt-4">
                  {group.leaderName} needs to acknowledge{' '}
                  <strong className="font-semibold">{assignment.title}</strong> for {group.name}.
                  Your status will update automatically for everyone once they do.
                </Alert>
              ) : null}

              {isGroup && !group ? (
                <Alert
                  tone="info"
                  title="Join a group for this course first"
                  className="mt-4"
                  action={
                    <Link
                      to={paths.groupForCourse(assignment.course.id)}
                      className={buttonClass('secondary', 'sm')}
                    >
                      Go to My groups
                    </Link>
                  }
                >
                  Group assignments are acknowledged by the group leader for the whole group. Join
                  or create a group in {assignment.course.code} to continue.
                </Alert>
              ) : null}

              {assignment.isOverdue && assignment.canAcknowledge ? (
                <Alert tone="warning" className="mt-4">
                  The due date has passed. You can still acknowledge, and it will be recorded as
                  late.
                </Alert>
              ) : null}

              {assignment.canAcknowledge ? (
                <div className="mt-6">
                  <Button
                    size="md"
                    className="w-full sm:w-auto"
                    onClick={() => setDialogOpen(true)}
                  >
                    {isGroup ? 'Acknowledge for the group' : 'Yes, I have submitted'}
                  </Button>
                </div>
              ) : null}

              {blocked === 'leader_only' && !group?.isLeader ? (
                <p className="mt-4 text-sm text-muted">
                  You don&apos;t need to do anything else. Your group leader will acknowledge on
                  behalf of {group?.name}.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        {group && isGroup ? <GroupRollPanel group={group} /> : null}
      </div>

      <ConfirmSubmissionDialog
        assignmentId={assignment.id}
        assignmentTitle={assignment.title}
        submissionType={assignment.submissionType}
        groupName={group?.name}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onConfirmed={handleConfirmed}
      />
    </div>
  );
}
