import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { rememberAccount } from './saved-accounts';
import { getUserFacingError } from './user-facing-error';
import { assertPasswordNotLeaked, PasswordSecurityError } from './password-security';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, username: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;

    // Keep the first screen responsive when browser storage stalls.
    // Session restoration continues in the background; late auth events still
    // update the session and route normally after the UI has been unblocked.
    const restoreTimeout = setTimeout(() => {
      if (!active) return;
      console.warn('[Lumo auth] Session restore is taking longer than 4 seconds; unblocking the app UI.');
      setLoading(false);
    }, 4_000);

    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (active) {
        if (event !== 'INITIAL_SESSION') authEventReceived = true;
        setSession(next);
      }
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && next?.user.email) {
        void rememberAccount(next.user.id, next.user.email).catch(() => undefined);
      }
    });

    const restoreSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (active && !authEventReceived) setSession(data.session);
      } catch {
        // A temporary storage/configuration failure must not trap the user
        // behind the splash loader. The login screen can explain setup issues.
        if (active && !authEventReceived) setSession(null);
      } finally {
        clearTimeout(restoreTimeout);
        if (active) setLoading(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
      clearTimeout(restoreTimeout);
      listener.subscription.unsubscribe();
    };
  }, []);

  const value: AuthContextValue = {
    session,
    loading,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      return error ? getUserFacingError(error, { context: 'auth', operation: 'sign in' }) : null;
    },
    signUp: async (email, password, username) => {
      try {
        await assertPasswordNotLeaked(password);
      } catch (error) {
        if (error instanceof PasswordSecurityError) return error.message;
        return "We couldn't verify this password's security right now. Check your connection and try again.";
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { username: username.trim().toLowerCase() } },
      });
      if (error) return getUserFacingError(error, { context: 'auth', operation: 'sign up' });
      if (!data.session) return getUserFacingError('email not confirmed', { context: 'auth', operation: 'sign up' });
      return null;
    },
    signOut: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
