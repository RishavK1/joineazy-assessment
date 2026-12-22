import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../lib/clipboard';
import { Button } from './Button';

export interface CopyButtonProps {
  value: string;
  /** Accessible prefix for the copied item, used in the toast, for example "OneDrive link". */
  what: string;
  label?: string;
}

/**
 * Copies a value to the clipboard. When the browser blocks or lacks clipboard
 * access the button says so inline and the value must stay visible nearby.
 */
export function CopyButton({ value, what, label = 'Copy link' }: CopyButtonProps) {
  const { notify } = useToast();
  const [failed, setFailed] = useState(false);

  const handleCopy = async (): Promise<void> => {
    const ok = await copyText(value);
    if (ok) {
      setFailed(false);
      notify(`${what} copied.`);
    } else {
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="ghost" onClick={() => void handleCopy()}>
        <Copy aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
        {label}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm font-medium text-danger-text">
          Couldn&apos;t copy. Select the link and copy it manually.
        </p>
      ) : null}
    </div>
  );
}
