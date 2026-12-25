import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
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
import type { AuthResponse } from '../../lib/types';
import { homeForRole, nextForRole, paths } from '../../routes/paths';
import { PasswordField } from './PasswordField';
import { loginSchema, type LoginValues } from './schemas';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const { signIn, notice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);
  // Show the expired-session notice until the page is left. It is copied into
  // local state so StrictMode's extra effect cleanup cannot erase it.
  const [shownNotice, setShownNotice] = useState<string | null>(notice);
  useEffect(() => {
    if (!notice) return;
    setShownNotice(notice);
    clearNotice();
  }, [notice, clearNotice]);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const response = await api<AuthResponse>('/auth/login', {
        method: 'POST',
        body: { email: values.email.trim(), password: values.password },
        auth: false,
        notifyOnUnauthorized: false,
      });
      signIn(response.token, response.user);
      navigate(
        nextForRole(response.user.role, searchParams.get('next')) ??
          homeForRole(response.user.role),
        {
          replace: true,
        },
      );
    } catch (error) {
      const mapped = serverErrorToForm(error, ['email', 'password']);
      for (const [field, message] of Object.entries(mapped.fields)) {
        setError(field as keyof LoginValues, { type: 'server', message });
      }
      setFormError(mapped.message);
    }
  });

  return (
    <AuthLayout>
      <h1 className="font-display text-3xl font-medium text-ink">Sign in</h1>
      <p className="mt-2 text-muted">Use your college email.</p>

      {shownNotice ? (
        <Alert tone="warning" className="mt-6">
          {shownNotice}
        </Alert>
      ) : null}
      {formError ? (
        <Alert tone="danger" className="mt-6">
          {formError}
        </Alert>
      ) : null}

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <TextField
            id="login-email"
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            error={errors.email?.message}
            {...register('email')}
          />
          <PasswordField
            id="login-password"
            label="Password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={isSubmitting}
          loadingLabel="Signing in..."
        >
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted">
        New here?{' '}
        <Link
          to={paths.register}
          className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Create a student account
        </Link>
        .
      </p>
    </AuthLayout>
  );
}
