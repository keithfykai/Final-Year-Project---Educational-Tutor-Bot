"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { FcGoogle } from "react-icons/fc";
import { Segmented, Spinner } from "@/components/ui/controls";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithPopup,
  GoogleAuthProvider,
} from "firebase/auth";
import { getAuthClient } from "../../../firebase/firebaseClient"; // <-- client-only auth

function friendlyAuthError(
  err: unknown,
  mode: "signin" | "signup" | "reset" | "google"
): string {
  const anyErr = err as { code?: string; message?: string };
  const code = anyErr?.code ?? "";

  const generic =
    mode === "reset"
      ? "Unable to send reset email. Please try again."
      : mode === "signup"
      ? "Unable to create your account. Please try again."
      : mode === "google"
      ? "Google sign-in failed. Please try again."
      : "Unable to sign in. Please try again.";

  switch (code) {
    // Sign in
    case "auth/invalid-credential":
    case "auth/wrong-password":
      return "Incorrect email or password.";
    case "auth/user-not-found":
      return "Account does not exist. Please sign up first.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a while and try again.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection and try again.";
    case "auth/user-disabled":
      return "This account has been disabled. Please contact support.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";

    // Sign up
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password is too weak. Please use at least 6 characters (mix letters and numbers if possible).";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is not enabled. Please enable it in Firebase Auth settings.";

    // Reset password
    case "auth/missing-email":
      return "Please enter your email address first.";
    case "auth/user-not-found":
      return "Account does not exist for this email.";

    // Google sign-in common errors
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/cancelled-popup-request":
      return "Google sign-in is already in progress. Please try again.";
    case "auth/popup-blocked":
      return "Popup blocked by your browser. Please allow popups and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with the same email but a different sign-in method. Try signing in using email/password first.";
    default:
      return generic;
  }
}

export default function SignInPage() {
  const [isSignIn, setIsSignIn] = React.useState(true);

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [name, setName] = React.useState("");

  const [rememberMe, setRememberMe] = React.useState(true);

  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);

  const [loading, setLoading] = React.useState(false);

  const [resetLoading, setResetLoading] = React.useState(false);
  const [resetMessage, setResetMessage] = React.useState("");

  const [googleLoading, setGoogleLoading] = React.useState(false);

  const [error, setError] = React.useState("");

  const router = useRouter();

  const clearAlerts = () => {
    setError("");
    setResetMessage("");
  };

  const applyPersistence = async () => {
    const auth = getAuthClient();
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    return auth;
  };

  const createSessionCookie = async () => {
    const auth = getAuthClient();
    const idToken = await auth.currentUser?.getIdToken(true);
    // If Firebase Admin is not configured, skip session cookie creation
    // and let client-side Firebase auth handle access control.
    if (!idToken) return;

    const res = await fetch("/api/sessionLogin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });

    if (!res.ok) {
      // Non-fatal: session cookie failed (e.g. Firebase Admin not configured).
      // Client-side Firebase auth is still valid for the current tab.
      console.warn("Session cookie creation failed:", res.status);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearAlerts();

    if (!email.trim()) {
      setError("Please enter your email.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    if (!isSignIn) {
      if (!name.trim()) {
        setError("Please enter a username.");
        return;
      }
      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setLoading(true);

    try {
      const auth = await applyPersistence();

      if (isSignIn) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        await createSessionCookie();
        router.push("/dashboard");
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(cred.user, { displayName: name.trim() });
        await createSessionCookie();
        router.push("/profile?new=true");
      }
    } catch (err: unknown) {
      const anyErr = err as { code?: string };
      console.error("[Auth error code]", anyErr?.code, err);
      setError(friendlyAuthError(err, isSignIn ? "signin" : "signup"));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    clearAlerts();

    if (!email.trim()) {
      setError("Please enter your email address first.");
      return;
    }

    try {
      setResetLoading(true);
      const auth = getAuthClient();
      await sendPasswordResetEmail(auth, email.trim());
      setResetMessage(
        "Password reset email sent. Please check your inbox (and spam folder)."
      );
    } catch (err: unknown) {
      setError(friendlyAuthError(err, "reset"));
    } finally {
      setResetLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearAlerts();
    setGoogleLoading(true);

    try {
      const auth = await applyPersistence();
      const provider = new GoogleAuthProvider();
      // Optional: force account selection each time
      provider.setCustomParameters({ prompt: "select_account" });

      await signInWithPopup(auth, provider);
      await createSessionCookie();
      // alert("Signed in with Google!");
      router.push("/dashboard");
    } catch (err: unknown) {
      setError(friendlyAuthError(err, "google"));
    } finally {
      setGoogleLoading(false);
    }
  };

  const busy = loading || resetLoading || googleLoading;

  const switchMode = (mode: "signin" | "signup") => {
    setIsSignIn(mode === "signin");
    clearAlerts();
    setPassword("");
    setConfirmPassword("");
  };

  return (
    <div className="flex flex-1 items-center justify-center px-5 py-8">
      <section className="glass w-full max-w-[26rem] p-6 sm:p-8" style={{ "--r": "36px" } as React.CSSProperties}>
        <Image src="/Eddy.png" alt="" width={66} height={72} className="mx-auto" priority />
        <h1 className="mt-3 text-center text-2xl font-bold">
          {isSignIn ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-1.5 text-center text-sm text-label-2">
          {isSignIn ? "Sign in to use Chat and Quiz." : "Save your chats and get help matched to your level."}
        </p>

        <Segmented
          className="mt-6"
          label="Sign in or create an account"
          options={[
            { value: "signin", label: "Sign in" },
            { value: "signup", label: "Create account" },
          ]}
          value={isSignIn ? "signin" : "signup"}
          onChange={switchMode}
        />

        <div aria-live="polite">
          {error && <p className="notice notice-bad mt-4">{error}</p>}
          {resetMessage && <p className="notice notice-good mt-4">{resetMessage}</p>}
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          {!isSignIn && (
            <Field label="Username" htmlFor="name">
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="field"
                placeholder="What should Eddy call you?"
                autoComplete="name"
              />
            </Field>
          )}

          <Field label="Email" htmlFor="email">
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              placeholder="you@example.com"
              autoComplete="email"
              inputMode="email"
            />
          </Field>

          <Field label="Password" htmlFor="password">
            <PasswordInput
              id="password"
              value={password}
              onChange={setPassword}
              visible={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
              placeholder={isSignIn ? "Enter your password" : "At least 6 characters"}
              autoComplete={isSignIn ? "current-password" : "new-password"}
            />
          </Field>

          {!isSignIn && (
            <Field label="Confirm password" htmlFor="confirmPassword">
              <PasswordInput
                id="confirmPassword"
                value={confirmPassword}
                onChange={setConfirmPassword}
                visible={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((v) => !v)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
              />
            </Field>
          )}

          <div className="flex min-h-9 items-center justify-between text-sm">
            <label className="flex cursor-pointer items-center gap-2.5 py-1.5 text-label-2">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="size-[18px] accent-accent"
              />
              Remember me
            </label>
            {isSignIn && (
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={busy}
                className="py-1.5 font-medium text-accent-text hover:underline disabled:opacity-50"
              >
                {resetLoading ? "Sending…" : "Forgot password?"}
              </button>
            )}
          </div>

          <button type="submit" disabled={busy} className="btn btn-primary w-full">
            {loading ? <><Spinner size={16} /> Just a moment…</> : isSignIn ? "Sign in" : "Create account"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-label-3">
          <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
        </div>

        <button type="button" onClick={handleGoogleSignIn} disabled={busy} className="btn btn-quiet w-full">
          {googleLoading ? <><Spinner size={16} /> Signing in…</> : <><FcGoogle size={19} /> Continue with Google</>}
        </button>
      </section>
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium">{label}</label>
      {children}
    </div>
  );
}

function PasswordInput({
  id, value, onChange, visible, onToggle, placeholder, autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  visible: boolean;
  onToggle: () => void;
  placeholder: string;
  autoComplete: string;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field !pr-12"
        placeholder={placeholder}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={onToggle}
        className="icon-btn !absolute right-1 top-[3px]"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
