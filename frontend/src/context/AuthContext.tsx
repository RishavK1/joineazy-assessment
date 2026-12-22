import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, AUTH_EXPIRED_EVENT, isApiError, readToken, writeToken } from '../lib/api';
import type { MeResponse, User } from '../lib/types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  /** Message shown on the sign-in page after an expired session. */
  notice: string | null;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  clearNotice: () => void;
  sessionError: string | null;
  retrySession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>(() => (readToken() ? 'loading' : 'anonymous'));
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retrySession = useCallback(() => {
    setStatus('loading');
    setSessionError(null);
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    const token = readToken();
    if (!token) {
      setStatus('anonymous');
      return;
    }
    let cancelled = false;
    api<MeResponse>('/auth/me', { notifyOnUnauthorized: false })
      .then((response) => {
        if (cancelled) return;
        setUser(response.user);
        setStatus('authenticated');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (!isApiError(error) || error.status !== 401) {
          setSessionError(
            isApiError(error) ? error.message : "Couldn't check your session. Try again.",
          );
          setStatus('error');
          return;
        }
        writeToken(null);
        setUser(null);
        setStatus('anonymous');
        queryClient.clear();
        setNotice('Your session expired. Sign in again.');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, queryClient]);

  useEffect(() => {
    const onExpired = (event: Event): void => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      writeToken(null);
      setUser(null);
      setStatus('anonymous');
      queryClient.clear();
      setNotice(detail?.message ?? 'Your session expired. Sign in again.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [queryClient]);

  const signIn = useCallback((token: string, nextUser: User) => {
    writeToken(token);
    setUser(nextUser);
    setStatus('authenticated');
    setNotice(null);
  }, []);

  const signOut = useCallback(() => {
    writeToken(null);
    setUser(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, notice, signIn, signOut, clearNotice, sessionError, retrySession }),
    [status, user, notice, signIn, signOut, clearNotice, sessionError, retrySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
