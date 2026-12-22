import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../../components/ui/IconButton';
import { TextField, type TextFieldProps } from '../../components/ui/Field';

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing'>;

/** Password input with a show/hide toggle that reports its state with aria-pressed. */
export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const { id } = props;
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <IconButton
          label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((current) => !current)}
          className="h-9 w-9"
        >
          {visible ? (
            <EyeOff aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
          ) : (
            <Eye aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
          )}
        </IconButton>
      }
    />
  );
}
