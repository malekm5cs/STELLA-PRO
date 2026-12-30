import {
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  GithubAuthProvider,
  GoogleAuthProvider,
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

import {
  getFirebaseAuth,
  googleProvider,
  testFirestoreConnection,
  workspaceProvider,
} from "./client";

const githubProvider = new GithubAuthProvider();
githubProvider.addScope("read:user");
githubProvider.addScope("user:email");

const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope("email");

// Keep the Workspace access token strictly in memory (never localStorage or sessionStorage).
let cachedWorkspaceToken: string | null = null;
let isConnectingWorkspace = false;

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  workspaceToken: string | null;
  workspaceEmail: string | null;
  signInWithGoogle: () => Promise<User>;
  signInWithGitHub: () => Promise<User>;
  signInWithFacebook: () => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<User>;
  resetPassword: (email: string) => Promise<void>;
  connectWorkspace: () => Promise<{ user: User; accessToken: string }>;
  disconnectWorkspace: () => void;
  clearWorkspaceToken: () => void;
  signOut: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [workspaceEmail, setWorkspaceEmail] = useState<string | null>(null);

  const clearWorkspaceToken = useCallback(() => {
    cachedWorkspaceToken = null;
    setWorkspaceToken(null);
    setWorkspaceEmail(null);
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    try {
      const auth = getFirebaseAuth();
      unsubscribe = onAuthStateChanged(
        auth,
        (nextUser) => {
          setUser(nextUser);
          if (!nextUser && !isConnectingWorkspace) {
            cachedWorkspaceToken = null;
            setWorkspaceToken(null);
            setWorkspaceEmail(null);
          }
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

  const connectWorkspace = useCallback(async () => {
    isConnectingWorkspace = true;
    try {
      const result = await signInWithPopup(getFirebaseAuth(), workspaceProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error("Could not obtain Google Workspace access token. Please try again.");
      }
      cachedWorkspaceToken = credential.accessToken;
      setUser(result.user);
      setWorkspaceToken(credential.accessToken);
      setWorkspaceEmail(result.user.email ?? null);
      return { user: result.user, accessToken: credential.accessToken };
    } finally {
      isConnectingWorkspace = false;
    }
  }, []);

  const disconnectWorkspace = useCallback(() => {
    const token = cachedWorkspaceToken;
    clearWorkspaceToken();
    if (token) {
      void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }).catch(() => {
        /* best-effort revocation */
      });
    }
  }, [clearWorkspaceToken]);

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
    clearWorkspaceToken();
    setUser(null);
  }, [clearWorkspaceToken]);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      workspaceToken,
      workspaceEmail,
      signInWithGoogle,
      signInWithGitHub,
      signInWithFacebook,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      connectWorkspace,
      disconnectWorkspace,
      clearWorkspaceToken,
      signOut,
    }),
    [
      user,
      authReady,
      workspaceToken,
      workspaceEmail,
      signInWithGoogle,
      signInWithGitHub,
      signInWithFacebook,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      connectWorkspace,
      disconnectWorkspace,
      clearWorkspaceToken,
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
