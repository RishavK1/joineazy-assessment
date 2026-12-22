import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { useToast } from '../../context/ToastContext';
import { queryKeys, useConfirmSubmission } from '../../hooks/queries';
import { isApiError } from '../../lib/api';
import type { ConfirmSubmissionResponse } from '../../lib/types';

export interface ConfirmSubmissionDialogProps {
  assignmentId: string;
  assignmentTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmed: (submission: ConfirmSubmissionResponse['submission']) => void;
}

/**
 * The second step of confirming: a dialog that names the assignment and the
 * consequence. While the request is in flight it cannot be dismissed, both
 * actions are disabled and repeated clicks send nothing.
 */
export function ConfirmSubmissionDialog({
  assignmentId,
  assignmentTitle,
  open,
  onOpenChange,
  onConfirmed,
}: ConfirmSubmissionDialogProps) {
  const mutation = useConfirmSubmission(assignmentId);
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const handleConfirm = async (): Promise<void> => {
    if (mutation.isPending) return;
    setError(null);
    const refreshSubmissionState = (): void => {
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.groupMe });
    };
    try {
      const response = await mutation.mutateAsync();
      onConfirmed(response.submission);
    } catch (caught) {
      if (isApiError(caught) && caught.code === 'ALREADY_CONFIRMED') {
        onOpenChange(false);
        notify('This assignment was already confirmed.');
        refreshSubmissionState();
        return;
      }
      if (isApiError(caught) && caught.status === 404) {
        onOpenChange(false);
        notify('This assignment is no longer available.', 'danger');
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
      title="Confirm submission?"
      description={
        <>
          You are confirming <strong className="font-semibold text-ink">{assignmentTitle}</strong>.
          This records that your work is uploaded to OneDrive. Your professor will see it as
          submitted. This can&apos;t be undone.
        </>
      }
      cancelLabel="Not yet"
      confirmLabel="Confirm submission"
      loadingLabel="Confirming..."
      loading={mutation.isPending}
      error={error}
      onConfirm={() => void handleConfirm()}
    />
  );
}
