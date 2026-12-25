import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { Select, TextField } from '../../components/ui/Field';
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
  useStudentCourses,
} from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { formatDate, pluralize } from '../../lib/format';
import { serverErrorToForm } from '../../lib/formErrors';
import { collapseWhitespace } from '../../lib/text';
import type { Group, GroupMember, StudentCourse } from '../../lib/types';

export const groupNameSchema = z.object({
  name: z.string().refine((value) => {
    const collapsed = collapseWhitespace(value);
    return collapsed.length >= 2 && collapsed.length <= 60;
  }, 'Use 2 to 60 characters for the group name.'),
});
type GroupNameValues = z.infer<typeof groupNameSchema>;

export const createGroupSchema = groupNameSchema.extend({
  courseId: z.string().min(1, 'Choose a course.'),
});
type CreateGroupValues = z.infer<typeof createGroupSchema>;

const addMemberSchema = z.object({
  identifier: z.string().refine((value) => {
    const trimmed = value.trim();
    return trimmed.length >= 3 && trimmed.length <= 254;
  }, 'Enter an email address or student ID.'),
});
type AddMemberValues = z.infer<typeof addMemberSchema>;

function CreateGroupPanel({
  courses,
  defaultCourseId,
}: {
  courses: StudentCourse[];
  defaultCourseId: string;
}) {
  const createGroup = useCreateGroup();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const initialCourse = courses.some((course) => course.id === defaultCourseId)
    ? defaultCourseId
    : (courses[0]?.id ?? '');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateGroupValues>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { courseId: initialCourse, name: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const response = await createGroup.mutateAsync({
        courseId: values.courseId,
        name: collapseWhitespace(values.name),
      });
      notify(`Group ${response.group.name} created for ${response.group.course.code}.`);
    } catch (error) {
      const mapped = serverErrorToForm(error, ['courseId', 'name']);
      for (const [field, message] of Object.entries(mapped.fields)) {
        setError(field as keyof CreateGroupValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  if (courses.length === 0) {
    return (
      <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
        <h2 className="font-display text-2xl font-medium text-ink">
          Groups are created per course.
        </h2>
        <p className="mt-2 max-w-prose text-muted">
          You aren&apos;t enrolled in any course yet, so there&apos;s nothing to form a group for.
          Your courses will appear once your professor adds you.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="create-group-heading"
      className="max-w-xl rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <h2 id="create-group-heading" className="font-display text-2xl font-medium text-ink">
        Create a group
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        You can be in one group per course. Pick a course, create a group, then add your teammates
        by email or student ID. The student who creates the group is its leader.
      </p>
      {formError ? (
        <Alert tone="danger" className="mt-4">
          {formError}
        </Alert>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <Select
          id="group-course"
          label="Course"
          error={errors.courseId?.message}
          {...register('courseId')}
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.code} · {course.title}
            </option>
          ))}
        </Select>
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
      className="rounded-md border border-border bg-inset/60 p-4"
    >
      <h3 className="font-display text-xl font-medium text-ink">Rename group</h3>
      {formError ? (
        <Alert tone="danger" className="mt-4">
          {formError}
        </Alert>
      ) : null}
      <div className="mt-4 flex flex-col gap-4">
        <TextField
          id={`rename-group-${group.id}`}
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
    'NOT_ENROLLED',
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
    <form onSubmit={onSubmit} noValidate className="border-b border-border p-4 sm:px-6">
      {formError ? (
        <Alert tone="danger" className="mb-4">
          {formError}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <TextField
          id={`add-member-${groupId}`}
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
          {member.isLeader ? (
            <span className="rounded-sm border border-border bg-inset px-2 py-1 text-xs font-medium leading-none text-muted">
              Leader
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
        {canRemove && !isYou ? (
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

function GroupCard({ group }: { group: Group }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [renaming, setRenaming] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<GroupMember | null>(null);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const removeMember = useRemoveMember(group.id);
  const leaveGroup = useLeaveGroup(group.id);
  const deleteGroup = useDeleteGroup(group.id);

  const me = group.members.find((member) => member.id === user?.id);
  const isLeader = me?.isLeader ?? group.leaderId === user?.id;
  const memberCount = group.members.length;
  const soleLeader = isLeader && memberCount === 1;
  const nextLeader = [...group.members]
    .filter((member) => !member.isLeader)
    .sort(
      (a, b) =>
        new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime() || a.id.localeCompare(b.id),
    )[0];
  const headingId = `group-heading-${group.id}`;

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

  const handleConfirmAction = async (): Promise<void> => {
    setActionError(null);
    if (confirmAction === 'delete') {
      try {
        await deleteGroup.mutateAsync();
        notify(`Group ${group.name} deleted.`);
        setConfirmAction(null);
      } catch (error) {
        setActionError(
          isApiError(error)
            ? error.message
            : 'Something went wrong. Check your connection and try again.',
        );
      }
      return;
    }
    if (confirmAction === 'leave') {
      try {
        const response = await leaveGroup.mutateAsync();
        const newLeader = group.members.find((member) => member.id === response.newLeaderId);
        notify(
          response.groupDeleted
            ? `You left and ${group.name} was deleted.`
            : isLeader && newLeader
              ? `You left ${group.name}. Leadership passed to ${newLeader.fullName}.`
              : `You left ${group.name}.`,
        );
        setConfirmAction(null);
      } catch (error) {
        setActionError(
          isApiError(error)
            ? error.message
            : 'Something went wrong. Check your connection and try again.',
        );
      }
    }
  };

  const leaveOpen = confirmAction === 'leave';
  const deleteOpen = confirmAction === 'delete';
  const busy = leaveGroup.isPending || deleteGroup.isPending;

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-lg border border-border bg-surface"
    >
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-xs font-medium text-primary">
              {group.course.code} · {group.course.title}
            </p>
            <h2
              id={headingId}
              className="mt-1 break-words font-display text-3xl font-medium text-ink"
            >
              {group.name}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {pluralize(memberCount, 'member')}. Leader:{' '}
              <span className="font-medium text-ink">{group.leaderName}</span>
              {isLeader ? ' (you)' : ''}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isLeader && !renaming ? (
              <Button variant="ghost" onClick={() => setRenaming(true)}>
                Rename
              </Button>
            ) : null}
            {isLeader && !soleLeader ? (
              <Button
                variant="danger-ghost"
                onClick={() => {
                  setActionError(null);
                  setConfirmAction('delete');
                }}
              >
                Delete group
              </Button>
            ) : null}
            <Button
              variant="danger-ghost"
              onClick={() => {
                setActionError(null);
                setConfirmAction('leave');
              }}
            >
              {soleLeader ? 'Leave and delete group' : 'Leave group'}
            </Button>
          </div>
        </div>

        <Alert
          tone={isLeader ? 'success' : 'info'}
          title={isLeader ? 'You are the group leader' : 'Group leader only'}
        >
          {isLeader
            ? `You can acknowledge group assignments for ${group.course.code} on behalf of everyone in ${group.name}.`
            : `${group.leaderName} is the leader of ${group.name}. Only the group leader can acknowledge group assignments for this course.`}
        </Alert>

        {renaming ? <RenameForm group={group} onDone={() => setRenaming(false)} /> : null}
      </div>

      <div className="border-t border-border">
        <div className="flex items-baseline justify-between gap-4 px-4 pb-2 pt-4 sm:px-6">
          <h3 className="font-display text-xl font-medium text-ink">Members</h3>
          <span className="text-sm text-muted tabular">{memberCount}</span>
        </div>
        {isLeader ? <AddMemberForm groupId={group.id} /> : null}
        <ul className="divide-y divide-border border-t border-border">
          {group.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isYou={member.id === user?.id}
              canRemove={isLeader}
              onRemove={(target) => {
                setRemoveError(null);
                setRemoveTarget(target);
              }}
            />
          ))}
        </ul>
      </div>

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removeMember.isPending) setRemoveTarget(null);
        }}
        title={removeTarget ? `Remove ${removeTarget.fullName}?` : 'Remove member?'}
        description={`They will leave ${group.name} for ${group.course.code}. Group acknowledgements already recorded stay on record.`}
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
          if (!open && !busy) setConfirmAction(null);
        }}
        title={soleLeader ? `Leave and delete ${group.name}?` : `Leave ${group.name}?`}
        description={
          soleLeader
            ? `You are the only member, so leaving deletes ${group.name} for ${group.course.code}. Group acknowledgements recorded for it will also be removed. This can't be undone.`
            : isLeader
              ? `Leadership of ${group.name} passes to ${nextLeader?.fullName ?? 'the longest-standing member'}. You will no longer be in this group for ${group.course.code}. Group acknowledgements already recorded stay on record.`
              : `You will leave ${group.name} for ${group.course.code}. Group acknowledgements already recorded stay on record.`
        }
        cancelLabel="Keep group"
        confirmLabel={soleLeader ? 'Leave and delete group' : 'Leave group'}
        loadingLabel={soleLeader ? 'Deleting...' : 'Leaving...'}
        destructive
        loading={leaveGroup.isPending}
        error={actionError}
        onConfirm={() => void handleConfirmAction()}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmAction(null);
        }}
        title={`Delete ${group.name}?`}
        description={`This removes ${group.name} for ${group.course.code} and its ${pluralize(memberCount, 'member')}. Group acknowledgements recorded for ${group.name} will also be removed. This can't be undone.`}
        cancelLabel="Keep group"
        confirmLabel="Delete group"
        loadingLabel="Deleting..."
        destructive
        loading={deleteGroup.isPending}
        error={actionError}
        onConfirm={() => void handleConfirmAction()}
      />
    </section>
  );
}

export function StudentGroup() {
  useDocumentTitle('My groups');
  const [searchParams] = useSearchParams();
  const selectedCourse = searchParams.get('course') ?? '';
  const groupsQuery = useGroupMe();
  const coursesQuery = useStudentCourses();

  if (groupsQuery.isPending || coursesQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="My groups" />
        <SkeletonRows rows={4} label="Loading your groups" />
      </div>
    );
  }

  if (groupsQuery.isError || coursesQuery.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="My groups" />
        <ErrorState
          title="Couldn't load your groups."
          description="Check your connection and try again."
          onRetry={() => {
            if (groupsQuery.isError) void groupsQuery.refetch();
            if (coursesQuery.isError) void coursesQuery.refetch();
          }}
        />
      </div>
    );
  }

  const groups = groupsQuery.data ?? [];
  const courses = coursesQuery.data ?? [];
  const groupedCourseIds = new Set(groups.map((group) => group.course.id));
  const coursesWithoutGroup = courses.filter((course) => !groupedCourseIds.has(course.id));
  const allCoursesGrouped = courses.length > 0 && coursesWithoutGroup.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="My groups"
        subtitle="You can be in one group per course. Group acknowledgements are always made by the group leader."
      />

      {groups.length > 0 ? (
        <section aria-labelledby="your-groups-heading" className="flex flex-col gap-4">
          <h2 id="your-groups-heading" className="font-display text-2xl font-medium text-ink">
            Your groups
          </h2>
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </section>
      ) : (
        <section className="rounded-lg border border-border bg-surface p-4 sm:p-6">
          <div className="flex items-start gap-3">
            <Users
              aria-hidden="true"
              strokeWidth={1.5}
              className="mt-1 h-5 w-5 shrink-0 text-muted"
            />
            <p className="max-w-prose text-muted">
              You&apos;re not in a group yet. Create one for a course, then add your teammates by
              email or student ID. You can be in one group per course.
            </p>
          </div>
        </section>
      )}

      {allCoursesGrouped ? (
        <section className="rounded-lg border border-border bg-surface p-4 sm:p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck
              aria-hidden="true"
              strokeWidth={1.5}
              className="mt-1 h-5 w-5 shrink-0 text-muted"
            />
            <p className="text-sm text-muted">
              You already have a group in every course you&apos;re enrolled in.
            </p>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-medium text-ink">
            {groups.length > 0 ? 'Create a group for another course' : 'Create a group'}
          </h2>
          <CreateGroupPanel courses={coursesWithoutGroup} defaultCourseId={selectedCourse} />
        </div>
      )}
    </div>
  );
}
