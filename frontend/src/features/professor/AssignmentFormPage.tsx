import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../../components/ui/Alert';
import { Button, buttonClass } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { RadioCard, Select, Textarea, TextField } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/PageHeader';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastContext';
import {
  useCreateAssignment,
  useProfessorAssignment,
  useProfessorCourses,
  useUpdateAssignment,
} from '../../hooks/queries';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isApiError } from '../../lib/api';
import { fromDatetimeLocalValue, timezoneLabel, toDatetimeLocalValue } from '../../lib/format';
import type { CreateAssignmentInput, ProfessorCourse } from '../../lib/types';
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
  courseId: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  submissionType: 'individual' | 'group';
}

interface SchemaOptions {
  editing: boolean;
  originalDueMs: number | null;
}

export function buildSchema({ editing, originalDueMs }: SchemaOptions) {
  return z.object({
    courseId: z.string().min(1, 'Choose a course.'),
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
    submissionType: z.enum(['individual', 'group'], {
      error: 'Choose individual or group submission.',
    }),
  });
}

const FIELD_ORDER: Array<keyof FormValues> = [
  'courseId',
  'title',
  'description',
  'dueDate',
  'onedriveLink',
  'submissionType',
];

const FIELD_LABEL: Record<keyof FormValues, string> = {
  courseId: 'Course',
  title: 'Title',
  description: 'Description',
  dueDate: 'Due date and time',
  onedriveLink: 'OneDrive link',
  submissionType: 'Submission type',
};

const FIELD_ANCHOR: Record<keyof FormValues, string> = {
  courseId: 'assignment-course',
  title: 'assignment-title',
  description: 'assignment-description',
  dueDate: 'assignment-due',
  onedriveLink: 'assignment-link',
  submissionType: 'submission-individual',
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
  const keys: Array<keyof FormValues> = [
    'courseId',
    'title',
    'description',
    'dueDate',
    'onedriveLink',
    'submissionType',
  ];
  if (error.fields) {
    for (const [key, message] of Object.entries(error.fields)) {
      if ((keys as string[]).includes(key)) {
        fields[key as keyof FormValues] = message;
      } else {
        unmatched = true;
      }
    }
  }
  if (error.code === 'COURSE_LOCKED') {
    fields.courseId = fields.courseId ?? error.message;
  }
  if (error.code === 'SUBMISSION_TYPE_LOCKED') {
    fields.submissionType = fields.submissionType ?? error.message;
  }
  const hasFields = Object.keys(fields).length > 0;
  if (hasFields && !unmatched) return { fields, message: null };
  return { fields, message: error.message };
}

function assignmentDefaults(
  assignment: ReturnType<typeof useProfessorAssignment>['data'] | undefined,
  defaultCourseId: string,
): FormValues {
  if (!assignment) {
    return {
      courseId: defaultCourseId,
      title: '',
      description: '',
      dueDate: '',
      onedriveLink: '',
      submissionType: 'individual',
    };
  }
  return {
    courseId: assignment.course.id,
    title: assignment.title,
    description: assignment.description,
    dueDate: toDatetimeLocalValue(assignment.dueDate),
    onedriveLink: assignment.onedriveLink,
    submissionType: assignment.submissionType,
  };
}

interface AssignmentFormProps {
  assignment?: ReturnType<typeof useProfessorAssignment>['data'];
  courses: ProfessorCourse[];
  defaultCourseId: string;
}

function AssignmentForm({ assignment, courses, defaultCourseId }: AssignmentFormProps) {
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

  // Once an assignment has acknowledgements its course and submission type are fixed.
  const locksOpen = Boolean(assignment);
  const courseLocked = locksOpen && Boolean(assignment?.hasAcknowledgements);
  const submissionTypeLocked = locksOpen && Boolean(assignment?.hasAcknowledgements);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    setError,
    reset,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: assignmentDefaults(assignment, defaultCourseId),
  });

  const submissionType = watch('submissionType');
  const title = watch('title');
  const description = watch('description');

  const cancelTo = assignment
    ? paths.professorAssignment(assignment.id)
    : paths.professorAssignments;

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

  const chooseSubmissionType = (value: string): void => {
    if (value !== 'individual' && value !== 'group') return;
    setValue('submissionType', value, { shouldDirty: true, shouldValidate: submitCount > 0 });
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const payload: CreateAssignmentInput = {
      courseId: values.courseId,
      title: collapseWhitespace(values.title),
      description: values.description.trim(),
      dueDate: fromDatetimeLocalValue(values.dueDate).toISOString(),
      onedriveLink: values.onedriveLink.trim(),
      submissionType: values.submissionType,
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
        navigate(paths.professorAssignment(assignment.id), { replace: true });
      } else {
        const response = await createAssignment.mutateAsync(payload);
        setSaved(true);
        savedRef.current = true;
        reset(values);
        notify('Assignment created.');
        navigate(paths.professorAssignment(response.assignment.id), { replace: true });
      }
    } catch (error) {
      const mapped = mapServerError(error);
      for (const [field, message] of Object.entries(mapped.fields)) {
        if (message) setError(field as keyof FormValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  const summaryErrors = FIELD_ORDER.flatMap((field) => {
    const message = errors[field]?.message;
    if (!message) return [];
    return [{ field, message }];
  });

  const focusField = (event: MouseEvent<HTMLAnchorElement>, field: keyof FormValues): void => {
    event.preventDefault();
    const target = document.getElementById(FIELD_ANCHOR[field]);
    target?.focus();
    target?.scrollIntoView({ block: 'center' });
  };

  const courseSelectable = courses.some((course) => course.id === getValues('courseId'));

  return (
    <>
      <div className="max-w-[1040px]">
        <Link
          to={paths.professorAssignments}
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
              ? 'Change the details or submission type. Once acknowledged, the course and type are locked.'
              : 'Set the details students will see, then choose the course and how they submit.'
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
            aria-labelledby="submission-heading"
            className="rounded-lg border border-border bg-surface p-4 sm:p-6"
          >
            <h2 id="submission-heading" className="font-display text-2xl font-medium text-ink">
              Course and submission
            </h2>
            <div className="mt-4 flex flex-col gap-4">
              <Select
                id="assignment-course"
                label="Course"
                disabled={courseLocked || courses.length === 0}
                helper={
                  courseLocked
                    ? 'This assignment already has acknowledgements, so its course cannot be changed.'
                    : 'Students enrolled in this course will see the assignment.'
                }
                error={errors.courseId?.message}
                {...register('courseId')}
              >
                {!courseSelectable && getValues('courseId') ? (
                  <option value={getValues('courseId')}>
                    {assignment?.course.code} · {assignment?.course.title}
                  </option>
                ) : null}
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code} · {course.title}
                  </option>
                ))}
              </Select>

              <fieldset>
                <legend className="mb-2 block text-sm font-medium text-ink">Submission type</legend>
                <div className="flex flex-col gap-3">
                  <RadioCard
                    id="submission-individual"
                    name="submissionType"
                    value="individual"
                    checked={submissionType === 'individual'}
                    disabled={submissionTypeLocked}
                    onChange={chooseSubmissionType}
                    title="Individual"
                    description="Each student acknowledges their own submission."
                  />
                  <RadioCard
                    id="submission-type-group"
                    name="submissionType"
                    value="group"
                    checked={submissionType === 'group'}
                    disabled={submissionTypeLocked}
                    onChange={chooseSubmissionType}
                    title="Group"
                    description="Only the group leader acknowledges, and it counts for every member of their group."
                  />
                </div>
                {submissionTypeLocked ? (
                  <p className="mt-2 text-sm text-muted">
                    This assignment already has acknowledgements, so its submission type cannot be
                    changed.
                  </p>
                ) : submissionType === 'group' ? (
                  <p className="mt-2 text-sm text-muted">
                    Students need to be in a group for this course before they can acknowledge. Only
                    the group leader can acknowledge, for the whole group.
                  </p>
                ) : null}
                {errors.submissionType ? (
                  <p
                    id="assignment-submission-error"
                    className="mt-2 text-sm font-medium text-danger-text"
                  >
                    {errors.submissionType.message}
                  </p>
                ) : null}
              </fieldset>
            </div>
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
  const [searchParams] = useSearchParams();
  const editing = Boolean(id);
  useDocumentTitle(editing ? 'Edit assignment' : 'New assignment');
  const assignmentQuery = useProfessorAssignment(id ?? '', { enabled: editing });
  const coursesQuery = useProfessorCourses();

  const backLink = (
    <Link
      to={paths.professorAssignments}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      Assignments
    </Link>
  );

  if ((editing && assignmentQuery.isPending) || coursesQuery.isPending) {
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
    coursesQuery.isError
  ) {
    return (
      <div className="flex max-w-[720px] flex-col gap-6">
        {backLink}
        <ErrorState
          title="Couldn't load the assignment form."
          description="Check your connection and try again."
          onRetry={() => {
            if (assignmentQuery.isError) void assignmentQuery.refetch();
            if (coursesQuery.isError) void coursesQuery.refetch();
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
            <Link to={paths.professorAssignments} className={buttonClass('primary', 'md')}>
              Back to assignments
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const courses = coursesQuery.data ?? [];
  const requestedCourse = searchParams.get('courseId') ?? '';
  const defaultCourseId = courses.some((course) => course.id === requestedCourse)
    ? requestedCourse
    : (courses[0]?.id ?? '');

  if (!editing && courses.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <section className="rounded-lg border border-border bg-surface p-6 sm:p-8">
          <h1 className="font-display text-3xl font-medium text-ink">
            You don&apos;t teach any courses yet.
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            Assignments belong to a course. Once a course is assigned to you, you can post
            assignments for the students enrolled in it.
          </p>
        </section>
      </div>
    );
  }

  return (
    <AssignmentForm
      key={assignmentQuery.data?.id ?? 'new'}
      assignment={editing ? assignmentQuery.data : undefined}
      courses={courses}
      defaultCourseId={defaultCourseId}
    />
  );
}
