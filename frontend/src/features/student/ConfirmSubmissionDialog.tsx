import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { useToast } from '../../context/ToastContext';
import { useConfirmSubmission } from '../../hooks/queries';
import { isApiError } from '../../lib/api';
import type { ConfirmSubmissionResponse, SubmissionType } from '../../lib/types';

export interface ConfirmSubmissionDialogProps {
  assignmentId: string;
  assignmentTitle: string;
  submissionType?: SubmissionType;
  groupName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmed: (submission: ConfirmSubmissionResponse['submission']) => void;
}

/**
 * The second step of acknowledging: a dialog that names the assignment and the
 * consequence. While the request is in flight it cannot be dismissed, both
 * actions are disabled and repeated clicks send nothing.
 */
export function ConfirmSubmissionDialog({
  assignmentId,
  assignmentTitle,
  submissionType = 'individual',
  groupName,
  open,
  onOpenChange,
  onConfirmed,
}: ConfirmSubmissionDialogProps) {
  const mutation = useConfirmSubmission(assignmentId);
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);
  const isGroup = submissionType === 'group';

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const handleConfirm = async (): Promise<void> => {
    if (mutation.isPending) return;
    setError(null);
    const refreshSubmissionState = (): void => {
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['groups'] });
      void queryClient.invalidateQueries({ queryKey: ['courses'] });
      void queryClient.invalidateQueries({ queryKey: ['professor'] });
    };
    try {
      const response = await mutation.mutateAsync();
      onConfirmed(response.submission);
    } catch (caught) {
      if (isApiError(caught) && caught.code === 'ALREADY_CONFIRMED') {
        onOpenChange(false);
        notify(
          isGroup
            ? 'This group submission was already acknowledged.'
            : 'This assignment was already confirmed.',
        );
        refreshSubmissionState();
        return;
      }
      if (isApiError(caught) && caught.status === 404) {
        onOpenChange(false);
        notify('This assignment is no longer available.', 'danger');
        refreshSubmissionState();
        return;
      }
      if (
        isApiError(caught) &&
        (caught.code === 'LEADER_ONLY' ||
          caught.code === 'GROUP_REQUIRED' ||
          caught.code === 'NOT_GROUP_LEADER')
      ) {
        setError(caught.message);
        refreshSubmissionState();
        return;
      }
      setError(
        isApiError(caught)
          ? caught.message
          : 'Something went wrong. Check your connection and try again.',
      );
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isGroup ? 'Acknowledge for your group?' : 'Confirm submission?'}
      description={
        isGroup ? (
          <>
            You are acknowledging{' '}
            <strong className="font-semibold text-ink">{assignmentTitle}</strong>
            {groupName ? (
              <>
                {' '}
                for <strong className="font-semibold text-ink">{groupName}</strong>
              </>
            ) : null}
            . This records that the group&apos;s work is uploaded to OneDrive for every member. Only
            the group leader can do this, and it can&apos;t be undone.
          </>
        ) : (
          <>
            You are confirming <strong className="font-semibold text-ink">{assignmentTitle}</strong>
            . This records that your work is uploaded to OneDrive. Your professor will see it as
            submitted. This can&apos;t be undone.
          </>
        )
      }
      cancelLabel="Not yet"
      confirmLabel={isGroup ? 'Acknowledge group' : 'Confirm submission'}
      loadingLabel={isGroup ? 'Acknowledging...' : 'Confirming...'}
      loading={mutation.isPending}
      error={error}
      onConfirm={() => void handleConfirm()}
    />
  );
}
