import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { TextField } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/PageHeader';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  useAddMember,
  useCreateGroup,
  useDeleteGroup,
  useGroupMe,
  useLeaveGroup,
  useRemoveMember,
  useRenameGroup,
} from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { formatDate, pluralize } from '../../lib/format';
import type { Group, GroupMember } from '../../lib/types';
import { serverErrorToForm } from '../../lib/formErrors';
import { collapseWhitespace } from '../../lib/text';

export const groupNameSchema = z.object({
  name: z.string().refine((value) => {
    const collapsed = collapseWhitespace(value);
    return collapsed.length >= 2 && collapsed.length <= 60;
  }, 'Use 2 to 60 characters for the group name.'),
});
type GroupNameValues = z.infer<typeof groupNameSchema>;

const addMemberSchema = z.object({
  identifier: z.string().refine((value) => {
    const trimmed = value.trim();
    return trimmed.length >= 3 && trimmed.length <= 254;
  }, 'Enter an email address or student ID.'),
});
type AddMemberValues = z.infer<typeof addMemberSchema>;

function CreateGroupPanel() {
  const createGroup = useCreateGroup();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<GroupNameValues>({
    resolver: zodResolver(groupNameSchema),
    defaultValues: { name: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const response = await createGroup.mutateAsync(collapseWhitespace(values.name));
      notify(`Group ${response.group.name} created.`);
    } catch (error) {
      const mapped = serverErrorToForm(error, ['name']);
      for (const [field, message] of Object.entries(mapped.fields)) {
        setError(field as keyof GroupNameValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  return (
    <section className="max-w-xl rounded-lg border border-border bg-surface p-4 sm:p-6">
      <p className="max-w-prose text-muted">
        You&apos;re not in a group yet. Create one, then add your teammates by email or student ID.
        You can be in one group at a time.
      </p>
      {formError ? (
        <Alert tone="danger" className="mt-4">
          {formError}
        </Alert>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextField
          id="group-name"
          label="Group name"
          autoComplete="off"
          helper="2 to 60 characters. Names are visible to your professor."
          error={errors.name?.message}
          {...register('name')}
        />
        <div>
          <Button type="submit" loading={isSubmitting} loadingLabel="Creating...">
            Create group
          </Button>
        </div>
      </form>
    </section>
  );
}

function RenameForm({ group, onDone }: { group: Group; onDone: () => void }) {
  const renameGroup = useRenameGroup(group.id);
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<GroupNameValues>({
    resolver: zodResolver(groupNameSchema),
    defaultValues: { name: group.name },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await renameGroup.mutateAsync(collapseWhitespace(values.name));
      notify('Group renamed.');
      onDone();
    } catch (error) {
      const parsed = isApiError(error) && error.fields?.name ? { name: error.fields.name } : null;
      const mapped = parsed
        ? { fields: parsed, message: null }
        : serverErrorToForm(error, ['name']);
      for (const [field, message] of Object.entries(mapped.fields)) {
        setError(field as keyof GroupNameValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="max-w-xl rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <h2 className="font-display text-2xl font-medium text-ink">Rename group</h2>
      {formError ? (
        <Alert tone="danger" className="mt-4">
          {formError}
        </Alert>
      ) : null}
      <div className="mt-4 flex flex-col gap-4">
        <TextField
          id="rename-group"
          label="Group name"
          autoComplete="off"
          autoFocus
          helper="2 to 60 characters. Names are visible to your professor."
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={isSubmitting} loadingLabel="Saving...">
            Save name
          </Button>
          <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onDone}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}

function AddMemberForm({ groupId }: { groupId: string }) {
  const addMember = useAddMember(groupId);
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AddMemberValues>({
    resolver: zodResolver(addMemberSchema),
    defaultValues: { identifier: '' },
  });

  const FIELD_CODES = [
    'STUDENT_NOT_FOUND',
    'SELF_ADD',
    'ALREADY_IN_GROUP',
    'STUDENT_IN_ANOTHER_GROUP',
  ];

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const response = await addMember.mutateAsync(values.identifier.trim());
      reset({ identifier: '' });
      notify(`Added ${response.member.fullName}.`);
    } catch (error) {
      if (isApiError(error)) {
        if (error.code === 'VALIDATION_ERROR' && error.fields?.identifier) {
          setError('identifier', { type: 'server', message: error.fields.identifier });
          return;
        }
        if (FIELD_CODES.includes(error.code)) {
          setError('identifier', { type: 'server', message: error.message });
          return;
        }
        setFormError(error.message);
        return;
      }
      setFormError('Something went wrong. Check your connection and try again.');
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="border-b border-border p-4 sm:p-6">
      {formError ? (
        <Alert tone="danger" className="mb-4">
          {formError}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <TextField
          id="add-member"
          label="Add a member"
          placeholder="Student email or student ID"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          containerClassName="min-w-0 flex-1"
          error={errors.identifier?.message}
          {...register('identifier')}
        />
        <Button
          type="submit"
          className="w-full shrink-0 sm:mt-7 sm:w-auto"
          loading={isSubmitting}
          loadingLabel="Adding..."
        >
          Add member
        </Button>
      </div>
    </form>
  );
}

function MemberRow({
  member,
  isYou,
  canRemove,
  onRemove,
}: {
  member: GroupMember;
  isYou: boolean;
  canRemove: boolean;
  onRemove: (member: GroupMember) => void;
}) {
  return (
    <li className="register-row grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_6rem] lg:items-center lg:gap-4 lg:px-6">
      <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_8rem] lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-words text-sm font-medium text-ink">{member.fullName}</span>
          {member.isOwner ? (
            <span className="rounded-sm border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
              Owner
            </span>
          ) : null}
          {isYou ? (
            <span className="rounded-sm bg-primary-tint px-2 py-1 text-xs font-medium leading-none text-primary">
              You
            </span>
          ) : null}
        </div>
        <div className="flex items-baseline justify-between gap-4 lg:block">
          <span className="text-sm text-muted lg:sr-only">Student ID</span>
          <span className="font-mono text-[13px] text-ink tabular">
            {member.studentCode ?? 'Not set'}
          </span>
        </div>
        <div className="flex min-w-0 items-baseline justify-between gap-4 lg:block">
          <span className="text-sm text-muted lg:sr-only">Email</span>
          <span className="break-all text-sm text-ink">{member.email}</span>
        </div>
        <div className="flex items-baseline justify-between gap-4 lg:block">
          <span className="text-sm text-muted lg:sr-only">Joined</span>
          <span className="text-sm text-muted tabular">{formatDate(member.joinedAt)}</span>
        </div>
      </div>
      <div className="flex justify-end">
        {canRemove && !isYou && !member.isOwner ? (
          <Button
            variant="danger-ghost"
            size="sm"
            aria-label={`Remove ${member.fullName}`}
            onClick={() => onRemove(member)}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function groupFacts(group: Group): string {
  const targeted =
    group.targetedAssignmentCount === 0
      ? 'No assignments target this group yet.'
      : `${pluralize(group.targetedAssignmentCount, 'assignment')} ${group.targetedAssignmentCount === 1 ? 'targets' : 'target'} this group.`;
  const confirmed =
    group.confirmedOnTargetedCount === 0
      ? 'No confirmations have been recorded for them yet.'
      : `${pluralize(group.confirmedOnTargetedCount, 'confirmation')} recorded across those assignments.`;
  return `${targeted} ${confirmed}`;
}

function GroupView({ group }: { group: Group }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [renaming, setRenaming] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<GroupMember | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const removeMember = useRemoveMember(group.id);
  const leaveGroup = useLeaveGroup(group.id);
  const deleteGroup = useDeleteGroup(group.id);

  const owner = group.members.find((member) => member.isOwner);
  const me = group.members.find((member) => member.id === user?.id);
  const isOwner = me?.isOwner ?? false;
  const otherMembers = group.members.filter((member) => !member.isOwner);
  const nextOwner = [...otherMembers].sort(
    (a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime(),
  )[0];
  const soleOwner = isOwner && group.members.length === 1;
  const memberCount = group.members.length;
  const meta = isOwner
    ? `${pluralize(memberCount, 'member')}. You own this group.`
    : `${pluralize(memberCount, 'member')}. ${owner?.fullName ?? 'Another student'} owns this group.`;

  const handleRemove = async (): Promise<void> => {
    if (!removeTarget) return;
    setRemoveError(null);
    try {
      await removeMember.mutateAsync(removeTarget.id);
      notify(`Removed ${removeTarget.fullName}.`);
      setRemoveTarget(null);
    } catch (error) {
      setRemoveError(
        isApiError(error)
          ? error.message
          : 'Something went wrong. Check your connection and try again.',
      );
    }
  };

  const handleLeave = async (): Promise<void> => {
    setLeaveError(null);
    try {
      const response = await leaveGroup.mutateAsync();
      notify(
        response.groupDeleted
          ? `You left and ${group.name} was deleted.`
          : isOwner && response.newOwnerId
            ? `You left ${group.name}. Ownership passed to the longest-standing member.`
            : `You left ${group.name}.`,
      );
      setLeaveOpen(false);
    } catch (error) {
      setLeaveError(
        isApiError(error)
          ? error.message
          : 'Something went wrong. Check your connection and try again.',
      );
    }
  };

  const handleDelete = async (): Promise<void> => {
    setLeaveError(null);
    try {
      const response = await deleteGroup.mutateAsync();
      const released = response.releasedAssignmentCount;
      notify(
        released === 0
          ? 'Group deleted.'
          : released === 1
            ? 'Group deleted. 1 assignment no longer targets it.'
            : `Group deleted. ${released} assignments no longer target it.`,
      );
      setLeaveOpen(false);
    } catch (error) {
      // A concurrent membership change (for example a new member joined) requires re-reading the group.
      setLeaveError(
        isApiError(error)
          ? error.message
          : 'Something went wrong. Check your connection and try again.',
      );
    }
  };

  const leaveActionLabel = isOwner
    ? soleOwner
      ? 'Leave and delete group'
      : 'Delete group'
    : 'Leave group';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={group.name}
        subtitle={meta}
        actions={
          <>
            {isOwner && !renaming ? (
              <Button variant="ghost" onClick={() => setRenaming(true)}>
                Rename
              </Button>
            ) : null}
            {!isOwner ? (
              <Button
                variant="danger-ghost"
                onClick={() => {
                  setLeaveError(null);
                  setLeaveOpen(true);
                }}
              >
                Leave group
              </Button>
            ) : null}
            {soleOwner ? (
              <Button
                variant="danger-ghost"
                onClick={() => {
                  setLeaveError(null);
                  setLeaveOpen(true);
                }}
              >
                Leave and delete group
              </Button>
            ) : null}
            {isOwner && !soleOwner ? (
              <Button
                variant="danger-ghost"
                onClick={() => {
                  setLeaveError(null);
                  setLeaveOpen(true);
                }}
              >
                Delete group
              </Button>
            ) : null}
          </>
        }
      />

      {renaming ? <RenameForm group={group} onDone={() => setRenaming(false)} /> : null}

      <p className="text-sm text-muted">{groupFacts(group)}</p>

      <section
        aria-labelledby="members-heading"
        className="overflow-hidden rounded-lg border border-border bg-surface"
      >
        <div className="flex items-baseline justify-between gap-4 p-4 sm:px-6 sm:py-4">
          <h2 id="members-heading" className="font-display text-2xl font-medium text-ink">
            Members
          </h2>
          <span className="text-sm text-muted tabular">{memberCount}</span>
        </div>
        {isOwner ? <AddMemberForm groupId={group.id} /> : null}
        <ul className="divide-y divide-border border-t border-border">
          {group.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isYou={member.id === user?.id}
              canRemove={isOwner}
              onRemove={(target) => {
                setRemoveError(null);
                setRemoveTarget(target);
              }}
            />
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removeMember.isPending) setRemoveTarget(null);
        }}
        title={removeTarget ? `Remove ${removeTarget.fullName}?` : 'Remove member?'}
        description="They will stop seeing assignments that target this group. Confirmations they already recorded stay on their record."
        cancelLabel="Keep member"
        confirmLabel="Remove member"
        loadingLabel="Removing..."
        destructive
        loading={removeMember.isPending}
        error={removeError}
        onConfirm={() => void handleRemove()}
      />

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={(open) => {
          if (!open && !leaveGroup.isPending && !deleteGroup.isPending) setLeaveOpen(false);
        }}
        title={
          soleOwner
            ? `Leave and delete ${group.name}?`
            : isOwner
              ? `Delete ${group.name}?`
              : `Leave ${group.name}?`
        }
        description={
          isOwner ? (
            <>
              Assignments that target {group.name} ({group.targetedAssignmentCount}) will no longer
              include its members. Confirmations already recorded stay on each student&apos;s
              record.{' '}
              {soleOwner
                ? 'You are the only member, so leaving deletes the group.'
                : `Ownership would otherwise pass to ${nextOwner?.fullName ?? 'the longest-standing member'}.`}
            </>
          ) : (
            <>
              You will stop seeing assignments that target {group.name}. Your past confirmations
              stay on your record.
            </>
          )
        }
        cancelLabel="Keep group"
        confirmLabel={leaveActionLabel}
        loadingLabel={isOwner ? 'Deleting...' : 'Leaving...'}
        destructive
        loading={isOwner ? deleteGroup.isPending || leaveGroup.isPending : leaveGroup.isPending}
        error={leaveError}
        onConfirm={() => {
          if (isOwner && !soleOwner) void handleDelete();
          else void handleLeave();
        }}
      />
    </div>
  );
}

export function StudentGroup() {
  useDocumentTitle('My group');
  const query = useGroupMe();

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your group" />
        <SkeletonRows rows={4} label="Loading your group" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your group" />
        <ErrorState
          title="Couldn't load your group."
          description="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const group = query.data ?? null;
  if (!group) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Your group" />
        <CreateGroupPanel />
      </div>
    );
  }
  return <GroupView key={group.id} group={group} />;
}
