import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { api } from '../../lib/api';
import { serverErrorToForm } from '../../lib/formErrors';
import { collapseWhitespace } from '../../lib/text';
import type { AuthResponse } from '../../lib/types';
import { nextForRole, paths } from '../../routes/paths';
import { PasswordField } from './PasswordField';
import { registerSchema, type RegisterValues } from './schemas';

const FIELDS = ['fullName', 'email', 'studentCode', 'password', 'confirmPassword'] as const;

export function RegisterPage() {
  useDocumentTitle('Create your student account');
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      studentCode: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const response = await api<AuthResponse>('/auth/register', {
        method: 'POST',
        body: {
          fullName: collapseWhitespace(values.fullName),
          email: values.email.trim().toLowerCase(),
          studentCode: values.studentCode.trim().toUpperCase(),
          password: values.password,
        },
        auth: false,
        notifyOnUnauthorized: false,
      });
      signIn(response.token, response.user);
      navigate(nextForRole('student', searchParams.get('next')) ?? paths.app, { replace: true });
    } catch (error) {
      const mapped = serverErrorToForm(error, FIELDS);
      for (const [field, message] of Object.entries(mapped.fields)) {
        setError(field as keyof RegisterValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  return (
    <AuthLayout registration>
      <h1 className="font-display text-3xl font-medium text-ink">Create student account</h1>
      <p className="mt-2 text-sm text-muted">Use your college email and student ID.</p>

      {formError ? (
        <Alert tone="danger" className="mt-6">
          {formError}
        </Alert>
      ) : null}

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            id="register-name"
            label="Full name"
            autoComplete="name"
            containerClassName="sm:col-span-2"
            error={errors.fullName?.message}
            {...register('fullName')}
          />
          <TextField
            id="register-email"
            label="College email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            error={errors.email?.message}
            {...register('email')}
          />
          <TextField
            id="register-student-code"
            label="Student ID"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            error={errors.studentCode?.message}
            className="font-mono text-sm"
            {...register('studentCode')}
          />
          <PasswordField
            id="register-password"
            label="Password"
            autoComplete="new-password"
            helper="At least 8 characters."
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordField
            id="register-confirm"
            label="Confirm password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
        </div>
        <Button
          type="submit"
          size="md"
          className="w-full"
          loading={isSubmitting}
          loadingLabel="Creating account..."
        >
          Create account
        </Button>
      </form>

      <p className="mt-4 text-sm text-muted">
        Already have an account?{' '}
        <Link
          to={paths.login}
          className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Sign in
        </Link>
        .
      </p>
    </AuthLayout>
  );
}
