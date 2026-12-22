import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../../components/ui/Alert';
import { Button, buttonClass } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { Checkbox, RadioCard, Textarea, TextField } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/PageHeader';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastContext';
import {
  useAdminAssignment,
  useAdminGroups,
  useCreateAssignment,
  useUpdateAssignment,
} from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import {
  fromDatetimeLocalValue,
  pluralize,
  timezoneLabel,
  toDatetimeLocalValue,
} from '../../lib/format';
import type {
  AdminAssignmentDetail,
  AdminGroupListItem,
  CreateAssignmentInput,
} from '../../lib/types';
import { collapseWhitespace } from '../../lib/text';
import { paths } from '../../routes/paths';

function isValidHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0 && value.length <= 2048;
  } catch {
    return false;
  }
}

interface FormValues {
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  targetType: 'all' | 'groups';
  groupIds: string[];
}

interface SchemaOptions {
  editing: boolean;
  originalDueMs: number | null;
}

export function buildSchema({ editing, originalDueMs }: SchemaOptions) {
  return z
    .object({
      title: z.string().refine((value) => {
        const collapsed = collapseWhitespace(value);
        return collapsed.length >= 3 && collapsed.length <= 120;
      }, 'Use 3 to 120 characters for the title.'),
      description: z.string().superRefine((value, ctx) => {
        const trimmed = value.trim();
        if (trimmed.length < 1) {
          ctx.addIssue({ code: 'custom', message: 'Add a description.' });
        } else if (trimmed.length > 2000) {
          ctx.addIssue({
            code: 'custom',
            message: 'Keep the description to 2000 characters or fewer.',
          });
        }
      }),
      dueDate: z.string().superRefine((value, ctx) => {
        if (!value) {
          ctx.addIssue({ code: 'custom', message: 'Choose a due date and time.' });
          return;
        }
        const date = fromDatetimeLocalValue(value);
        if (Number.isNaN(date.getTime())) {
          ctx.addIssue({ code: 'custom', message: 'Enter a full date and time.' });
          return;
        }
        // Editing without moving the due date is allowed even after it has passed.
        if (editing && originalDueMs !== null && date.getTime() === originalDueMs) return;
        if (date.getTime() < Date.now() + 60_000) {
          ctx.addIssue({
            code: 'custom',
            message: 'Choose a due date at least a minute from now.',
          });
          return;
        }
        const year = date.getFullYear();
        if (year < 2020 || year > 2100) {
          ctx.addIssue({
            code: 'custom',
            message: 'Choose a due date between the years 2020 and 2100.',
          });
        }
      }),
      onedriveLink: z.string().superRefine((value, ctx) => {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
          ctx.addIssue({ code: 'custom', message: 'Add the OneDrive link.' });
        } else if (trimmed.length > 2048) {
          ctx.addIssue({ code: 'custom', message: 'Use a link with 2048 characters or fewer.' });
        } else if (!isValidHttpsUrl(trimmed)) {
          ctx.addIssue({
            code: 'custom',
            message: 'Enter a full link that starts with https:// and has no spaces.',
          });
        }
      }),
      targetType: z.enum(['all', 'groups']),
      groupIds: z.array(z.string()),
    })
    .superRefine((values, ctx) => {
      if (values.targetType === 'groups' && values.groupIds.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['groupIds'], message: 'Choose at least one group.' });
      }
    });
}

const FIELD_ORDER: Array<keyof FormValues> = [
  'title',
  'description',
  'dueDate',
  'onedriveLink',
  'groupIds',
];

const FIELD_LABEL: Record<keyof FormValues, string> = {
  title: 'Title',
  description: 'Description',
  dueDate: 'Due date and time',
  onedriveLink: 'OneDrive link',
  targetType: 'Who gets this',
  groupIds: 'Groups',
};

const FIELD_ANCHOR: Record<keyof FormValues, string> = {
  title: 'assignment-title',
  description: 'assignment-description',
  dueDate: 'assignment-due',
  onedriveLink: 'assignment-link',
  targetType: 'target-all',
  groupIds: 'assignment-groups',
};

function mapServerError(error: unknown): {
  fields: Partial<Record<keyof FormValues, string>>;
  message: string | null;
} {
  if (!isApiError(error)) {
    return { fields: {}, message: 'Something went wrong. Check your connection and try again.' };
  }
  const fields: Partial<Record<keyof FormValues, string>> = {};
  let unmatched = false;
  if (error.fields) {
    for (const [key, message] of Object.entries(error.fields)) {
      if (key === 'title' || key === 'description' || key === 'dueDate' || key === 'onedriveLink') {
        fields[key] = message;
      } else if (key === 'target' || key.startsWith('target.')) {
        fields.groupIds = fields.groupIds ?? message;
      } else {
        unmatched = true;
      }
    }
  }
  if (error.code === 'TARGET_GROUP_LOCKED' || error.code === 'CONFIRMED_GROUPS_REQUIRED') {
    fields.groupIds = fields.groupIds ?? error.message;
  }
  const hasFields = Object.keys(fields).length > 0;
  if (hasFields && !unmatched) return { fields, message: null };
  return { fields, message: error.message };
}

function assignmentDefaults(assignment: AdminAssignmentDetail | undefined): FormValues {
  if (!assignment) {
    return {
      title: '',
      description: '',
      dueDate: '',
      onedriveLink: '',
      targetType: 'all',
      groupIds: [],
    };
  }
  return {
    title: assignment.title,
    description: assignment.description,
    dueDate: toDatetimeLocalValue(assignment.dueDate),
    onedriveLink: assignment.onedriveLink,
    targetType: assignment.targetType,
    groupIds: assignment.targets.groups.map((group) => group.id),
  };
}

interface AssignmentFormProps {
  assignment?: AdminAssignmentDetail;
  groups: AdminGroupListItem[];
}

function AssignmentForm({ assignment, groups }: AssignmentFormProps) {
  const editing = Boolean(assignment);
  const navigate = useNavigate();
  const { notify } = useToast();
  const createAssignment = useCreateAssignment();
  const updateAssignment = useUpdateAssignment(assignment?.id ?? '');
  const timezone = useMemo(() => timezoneLabel(), []);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const savedRef = useRef(false);

  const originalDueMs = useMemo(() => {
    if (!assignment) return null;
    return fromDatetimeLocalValue(toDatetimeLocalValue(assignment.dueDate)).getTime();
  }, [assignment]);

  const schema = useMemo(() => buildSchema({ editing, originalDueMs }), [editing, originalDueMs]);

  // Targeted groups that already have confirmations cannot be unchecked.
  const lockedGroups = useMemo(() => {
    const map = new Map<string, number>();
    if (assignment && assignment.targetType === 'groups') {
      for (const entry of assignment.groupConfirmations) {
        map.set(entry.groupId, entry.confirmedCount);
      }
    }
    return map;
  }, [assignment]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    setError,
    clearErrors,
    reset,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: assignmentDefaults(assignment),
  });

  const targetType = watch('targetType');
  const groupIds = watch('groupIds');
  const title = watch('title');
  const description = watch('description');

  const cancelTo = assignment ? paths.adminAssignment(assignment.id) : paths.adminAssignments;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty &&
      !savedRef.current &&
      `${currentLocation.pathname}${currentLocation.search}` !==
        `${nextLocation.pathname}${nextLocation.search}`,
  );

  useEffect(() => {
    if (!isDirty || saved) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, saved]);

  const chooseTarget = (value: string): void => {
    if (value !== 'all' && value !== 'groups') return;
    setValue('targetType', value, { shouldDirty: true });
    if (value === 'groups') {
      const merged = Array.from(new Set([...getValues('groupIds'), ...lockedGroups.keys()]));
      setValue('groupIds', merged, { shouldDirty: true });
    } else {
      clearErrors('groupIds');
    }
  };

  const toggleGroup = (id: string, checked: boolean): void => {
    if (lockedGroups.has(id)) return;
    const current = getValues('groupIds');
    const next = checked ? [...current, id] : current.filter((value) => value !== id);
    setValue('groupIds', Array.from(new Set(next)), {
      shouldDirty: true,
      shouldValidate: Boolean(errors.groupIds) || submitCount > 0,
    });
  };

  const onSubmit = handleSubmit(
    async (values) => {
      setFormError(null);
      const orderedGroupIds =
        values.targetType === 'groups'
          ? groups
              .filter((group) => values.groupIds.includes(group.id) || lockedGroups.has(group.id))
              .map((group) => group.id)
          : [];
      const payload: CreateAssignmentInput = {
        title: collapseWhitespace(values.title),
        description: values.description.trim(),
        dueDate: fromDatetimeLocalValue(values.dueDate).toISOString(),
        onedriveLink: values.onedriveLink.trim(),
        target:
          values.targetType === 'all'
            ? { type: 'all' }
            : { type: 'groups', groupIds: orderedGroupIds },
      };
      try {
        if (assignment) {
          const { dueDate, ...otherFields } = payload;
          await updateAssignment.mutateAsync(
            values.dueDate === toDatetimeLocalValue(assignment.dueDate)
              ? otherFields
              : { ...otherFields, dueDate },
          );
          setSaved(true);
          savedRef.current = true;
          reset(values);
          notify('Assignment updated.');
          navigate(paths.adminAssignment(assignment.id), { replace: true });
        } else {
          const response = await createAssignment.mutateAsync(payload);
          setSaved(true);
          savedRef.current = true;
          reset(values);
          notify('Assignment created.');
          navigate(paths.adminAssignment(response.assignment.id), { replace: true });
        }
      } catch (error) {
        const mapped = mapServerError(error);
        for (const [field, message] of Object.entries(mapped.fields)) {
          if (message) setError(field as keyof FormValues, { type: 'server', message });
        }
        setFormError(mapped.message);
        if (mapped.fields.groupIds && getValues('targetType') !== 'groups') {
          setValue('targetType', 'groups', { shouldDirty: false });
        }
      }
    },
    (invalidErrors) => {
      // React Hook Form focuses the first invalid registered input; group checkboxes need help.
      if (invalidErrors.groupIds) {
        const firstId = groups[0]?.id;
        if (firstId) document.getElementById(`group-${firstId}`)?.focus();
      }
    },
  );

  const summaryErrors = FIELD_ORDER.flatMap((field) => {
    const message = errors[field]?.message;
    if (!message) return [];
    return [{ field, message }];
  });

  const focusField = (event: MouseEvent<HTMLAnchorElement>, field: keyof FormValues): void => {
    event.preventDefault();
    let target = document.getElementById(FIELD_ANCHOR[field]);
    if (field === 'groupIds') {
      const firstId = groups[0]?.id;
      target = firstId ? document.getElementById(`group-${firstId}`) : null;
    }
    target?.focus();
    target?.scrollIntoView({ block: 'center' });
  };

  return (
    <>
      <div className="max-w-[1040px]">
        <Link
          to={paths.adminAssignments}
          className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
          Assignments
        </Link>

        <PageHeader
          className="mt-4"
          title={editing ? 'Edit assignment' : 'New assignment'}
          subtitle={
            editing
              ? 'Change the details or who gets this. Confirmed groups stay assigned.'
              : 'Set the details students will see, then choose who gets it.'
          }
        />

        {formError ? (
          <Alert tone="danger" className="mt-6">
            {formError}
          </Alert>
        ) : null}
        {submitCount > 0 && summaryErrors.length > 0 ? (
          <Alert tone="danger" title="Check these fields before saving." className="mt-6">
            <ul className="list-disc pl-4">
              {summaryErrors.map(({ field, message }) => (
                <li key={field}>
                  <a
                    href={`#${FIELD_ANCHOR[field]}`}
                    onClick={(event) => focusField(event, field)}
                    className="underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {FIELD_LABEL[field]}: {message}
                  </a>
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}

        <form
          onSubmit={onSubmit}
          noValidate
          className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
        >
          <section
            aria-labelledby="details-heading"
            className="rounded-lg border border-border bg-surface p-4 sm:p-6"
          >
            <h2 id="details-heading" className="font-display text-2xl font-medium text-ink">
              Assignment details
            </h2>
            <div className="mt-4 flex flex-col gap-4">
              <TextField
                id="assignment-title"
                label="Title"
                autoComplete="off"
                maxLength={140}
                labelAside={title.length > 80 ? `${title.length} of 120` : undefined}
                error={errors.title?.message}
                {...register('title')}
              />
              <Textarea
                id="assignment-description"
                label="Description"
                rows={4}
                helper="Shown to students on the assignment page."
                labelAside={description.length > 1800 ? `${description.length} of 2000` : undefined}
                error={errors.description?.message}
                {...register('description')}
              />
              <TextField
                id="assignment-due"
                label="Due date and time"
                type="datetime-local"
                helper={`Your time: ${timezone}`}
                error={errors.dueDate?.message}
                {...register('dueDate')}
              />
              <TextField
                id="assignment-link"
                label="OneDrive link"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://"
                helper="Paste the https:// link students should upload to."
                error={errors.onedriveLink?.message}
                {...register('onedriveLink')}
              />
            </div>
          </section>

          <section
            aria-labelledby="target-heading"
            className="rounded-lg border border-border bg-surface p-4 sm:p-6"
          >
            <h2 id="target-heading" className="font-display text-2xl font-medium text-ink">
              Who gets this
            </h2>
            <fieldset className="mt-4">
              <legend className="sr-only">Who gets this</legend>
              <div className="flex flex-col gap-3">
                <RadioCard
                  id="target-all"
                  name="targetType"
                  value="all"
                  checked={targetType === 'all'}
                  onChange={chooseTarget}
                  title="All students"
                  description="Every student sees it, with or without a group."
                />
                <RadioCard
                  id="target-groups"
                  name="targetType"
                  value="groups"
                  checked={targetType === 'groups'}
                  onChange={chooseTarget}
                  title="Specific groups"
                  description="Only members of the selected groups see it."
                />
              </div>
            </fieldset>

            {targetType === 'groups' ? (
              <div className="mt-4" id="assignment-groups">
                {groups.length === 0 ? (
                  <p className="rounded-md border border-border-strong/50 bg-inset p-4 text-sm text-ink">
                    No student groups exist yet. Choose All students, or wait for students to form
                    groups.
                  </p>
                ) : (
                  <div>
                    <p className="text-sm font-medium text-ink">Groups</p>
                    {lockedGroups.size > 0 ? (
                      <p className="mt-1 text-sm text-muted">
                        Groups with confirmed submissions are locked and must stay assigned.
                      </p>
                    ) : null}
                    <ul className="mt-2 divide-y divide-border rounded-md border border-border px-4">
                      {groups.map((group) => {
                        const lockedCount = lockedGroups.get(group.id);
                        const locked = lockedCount !== undefined;
                        const checked = locked || groupIds.includes(group.id);
                        return (
                          <li key={group.id}>
                            <Checkbox
                              id={`group-${group.id}`}
                              checked={checked}
                              disabled={locked}
                              onChange={(next) => toggleGroup(group.id, next)}
                              describedBy={errors.groupIds ? 'assignment-groups-error' : undefined}
                              invalid={Boolean(errors.groupIds)}
                              label={group.name}
                              description={
                                <>
                                  {pluralize(group.memberCount, 'member')}. Owner: {group.ownerName}
                                  .
                                  {locked
                                    ? ` ${pluralize(lockedCount, 'member')} already confirmed, so this group must stay assigned.`
                                    : ''}
                                </>
                              }
                            />
                          </li>
                        );
                      })}
                    </ul>
                    {errors.groupIds ? (
                      <p
                        id="assignment-groups-error"
                        className="mt-2 text-sm font-medium text-danger-text"
                      >
                        {errors.groupIds.message}
                      </p>
                    ) : null}
                  </div>
                )}
                {groups.length === 0 && errors.groupIds ? (
                  <p className="mt-2 text-sm font-medium text-danger-text">
                    {errors.groupIds.message}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:col-span-2">
            <Button
              type="submit"
              size="lg"
              loading={isSubmitting}
              loadingLabel={editing ? 'Saving...' : 'Creating...'}
            >
              {editing ? 'Save changes' : 'Create assignment'}
            </Button>
            <Link to={cancelTo} className={buttonClass('secondary', 'lg')}>
              Cancel
            </Link>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.state === 'blocked') blocker.reset();
        }}
        title="Discard unsaved changes?"
        description="Your edits to this assignment haven't been saved. Leaving this page discards them."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        destructive
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      />
    </>
  );
}

export function AssignmentFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  useDocumentTitle(editing ? 'Edit assignment' : 'New assignment');
  const assignmentQuery = useAdminAssignment(id ?? '', { enabled: editing });
  const groupsQuery = useAdminGroups();

  const backLink = (
    <Link
      to={paths.adminAssignments}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      Assignments
    </Link>
  );

  if ((editing && assignmentQuery.isPending) || groupsQuery.isPending) {
    return (
      <div className="max-w-[720px]">
        {backLink}
        <PageHeader className="mt-4" title={editing ? 'Edit assignment' : 'New assignment'} />
        <SkeletonRows rows={5} label="Loading assignment form" className="mt-6" />
      </div>
    );
  }

  if (
    (assignmentQuery.isError &&
      !(isApiError(assignmentQuery.error) && assignmentQuery.error.status === 404)) ||
    groupsQuery.isError
  ) {
    return (
      <div className="flex max-w-[720px] flex-col gap-6">
        {backLink}
        <ErrorState
          title="Couldn't load the assignment form."
          description="Check your connection and try again."
          onRetry={() => {
            if (assignmentQuery.isError) void assignmentQuery.refetch();
            if (groupsQuery.isError) void groupsQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (assignmentQuery.isError) {
    return (
      <div className="flex max-w-[720px] flex-col gap-6">
        {backLink}
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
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
      </div>
    );
  }

  return (
    <AssignmentForm
      key={assignmentQuery.data?.id ?? 'new'}
      assignment={editing ? assignmentQuery.data : undefined}
      groups={groupsQuery.data ?? []}
    />
  );
}
