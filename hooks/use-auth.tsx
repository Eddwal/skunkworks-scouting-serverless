'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  onIdTokenChanged,
  signOut as firebaseSignOut,
  signInWithGoogle as firebaseSignInWithGoogle,
} from '@/lib/firebase/auth';
import { clearStoredPages } from '@/lib/offline/page-cache';

/** The cookie lib/firebase/server-auth.ts reads. */
const setTokenCookie = (token: string) => {
  document.cookie = `firebaseAuthToken=${token}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax`;
};

interface AuthContextType {
  user: User | null;
  loading: boolean;
  claims: Record<string, any>;
  signInWithGoogle: typeof firebaseSignInWithGoogle;
  signOut: typeof firebaseSignOut;
  /**
   * Gets a new ID token and hands it to the server, so the next request counts as
   * signed in. Rejects without internet; the user then stays signed in here.
   */
  renewSignIn: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  claims: {},
  signInWithGoogle: firebaseSignInWithGoogle,
  signOut: firebaseSignOut,
  renewSignIn: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [claims, setClaims] = useState<Record<string, any>>({});

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const idTokenResult = await currentUser.getIdTokenResult();
          setClaims(idTokenResult.claims);
          // Set cookie as fallback for Service Worker race conditions or when offline
          setTokenCookie(idTokenResult.token);
        } catch (error) {
          console.warn("Could not fetch claims (likely offline). Keeping existing state.", error);
          // Don't clear claims/cookie here so the user stays logged in while offline.
        }
      } else {
        document.cookie = `firebaseAuthToken=; path=/; max-age=0`;
        // They hold scouting data. After the cookie, so later requests can't store more.
        clearStoredPages().catch((error) => console.warn('Could not remove the stored pages:', error));
        setClaims({});
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const renewSignIn = useCallback(async () => {
    if (user) setTokenCookie(await user.getIdToken(true));
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        claims,
        signInWithGoogle: firebaseSignInWithGoogle,
        signOut: firebaseSignOut,
        renewSignIn,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
