import {
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  GithubAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { getFirebaseAuth, googleProvider, testFirestoreConnection } from "./client";

const appleProvider = new OAuthProvider("apple.com");
appleProvider.addScope("email");
appleProvider.addScope("name");

const githubProvider = new GithubAuthProvider();
githubProvider.addScope("read:user");
githubProvider.addScope("user:email");

const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope("email");

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  signInWithGoogle: () => Promise<User>;
  signInWithApple: () => Promise<User>;
  signInWithGitHub: () => Promise<User>;
  signInWithFacebook: () => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<User>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    try {
      const auth = getFirebaseAuth();
      unsubscribe = onAuthStateChanged(
        auth,
        (nextUser) => {
          setUser(nextUser);
          setAuthReady(true);
        },
        (err) => {
          console.error("Firebase Auth state error:", err);
          setAuthReady(true);
        },
      );
    } catch (err) {
      console.error("Firebase Auth failed to initialize:", err);
      setAuthReady(true);
    }
    void testFirestoreConnection().catch(() => {
      /* handled in client helper */
    });
    return () => {
      unsubscribe?.();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(getFirebaseAuth(), googleProvider);
    setUser(result.user);
    return result.user;
  }, []);

  const signInWithApple = useCallback(async () => {
    const result = await signInWithPopup(getFirebaseAuth(), appleProvider);
    setUser(result.user);
    return result.user;
  }, []);

  const signInWithGitHub = useCallback(async () => {
    const result = await signInWithPopup(getFirebaseAuth(), githubProvider);
    setUser(result.user);
    return result.user;
  }, []);

  const signInWithFacebook = useCallback(async () => {
    const result = await signInWithPopup(getFirebaseAuth(), facebookProvider);
    setUser(result.user);
    return result.user;
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const result = await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
    setUser(result.user);
    return result.user;
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const result = await createUserWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      const name = displayName?.trim();
      if (name) {
        await updateProfile(result.user, { displayName: name.slice(0, 60) });
      }
      void sendEmailVerification(result.user).catch(() => {
        /* user can request verification again later */
      });
      setUser(result.user);
      return result.user;
    },
    [],
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getFirebaseAuth());
    setUser(null);
  }, []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      signInWithGoogle,
      signInWithApple,
      signInWithGitHub,
      signInWithFacebook,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      signOut,
    }),
    [
      user,
      authReady,
      signInWithGoogle,
      signInWithApple,
      signInWithGitHub,
      signInWithFacebook,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      signOut,
    ],
  );

  return <FirebaseAuthContext.Provider value={value}>{children}</FirebaseAuthContext.Provider>;
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error("useFirebaseAuth must be used inside <FirebaseProvider>.");
  }
  return ctx;
}
