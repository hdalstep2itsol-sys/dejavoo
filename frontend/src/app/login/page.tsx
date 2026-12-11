"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/AuthProvider";
import { roleHome } from "@/auth/types";
import { ApiError } from "@/lib/api";
import { PhaseOneIcon } from "@/design/PhaseOneIcon";
import { phaseOneFont } from "@/design/phaseOneFont";
import { BrandLogo } from "@/design/BrandLogo";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { FeedbackToast, FieldError } from "@/design/FeedbackToast";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!loading && user) router.replace(roleHome[user.role]);
  }, [loading, router, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setFieldErrors({});
    try {
      const authenticatedUser = await login(email, password);
      router.replace(roleHome[authenticatedUser.role]);
    } catch (caught) {
      setFieldErrors(caught instanceof ApiError ? caught.errors : {});
      setError(caught instanceof ApiError
        ? caught.errors.email?.[0] ?? caught.message
        : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || user) {
    return <main className={`min-h-screen bg-[#F5F7F5] ${phaseOneFont.className}`}><LoadingSpinner label="Checking your session" className="min-h-screen" /></main>;
  }

  return (
    <main className={`min-h-screen bg-[#F5F7F5] text-[#202923] ${phaseOneFont.className}`}>
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(460px,0.9fr)]">
        <section className="relative flex min-h-[270px] flex-col overflow-hidden bg-[#192D25] px-7 py-8 text-white sm:px-12 lg:min-h-screen lg:px-16 lg:py-12">
          <div className="absolute -right-32 -top-40 h-[390px] w-[390px] rounded-full border border-white/10 bg-white/[0.03]" aria-hidden="true" />
          <div className="absolute -bottom-48 -left-28 h-[470px] w-[470px] rounded-full border border-white/10 bg-[#356B45]/25" aria-hidden="true" />
          <div className="relative flex items-center gap-3">
            <BrandLogo />
            <span className="text-sm font-semibold tracking-wide">Spring Back Logistics Hub</span>
          </div>
          <div className="relative mt-auto max-w-xl pb-2 pt-16 lg:pb-14">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-[#D7E9DA] backdrop-blur-sm"><PhaseOneIcon name="shield" className="size-4" /> Private operations platform</span>
            <h1 className="mt-6 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">A clearer view of every load, route and location.</h1>
            <p className="mt-5 max-w-md text-sm leading-7 text-[#CBD9CD] sm:text-base">The workspace for Spring Back Mattress Recycling’s authorized logistics team.</p>
          </div>
          <p className="relative hidden text-xs text-[#A9C0AE] lg:block">Spring Back Mattress Recycling</p>
        </section>

        <section className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 xl:px-24">
          <div className="mx-auto w-full max-w-[430px]">
            <div className="mb-10 flex size-12 items-center justify-center rounded-2xl bg-[#E8F0E9] text-[#356B45]"><PhaseOneIcon name="truck" className="size-6" /></div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#356B45]">Welcome back</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Sign in to your hub</h2>
            <p className="mt-3 text-sm leading-6 text-[#6B756F]">Enter the credentials provided by your administrator.</p>

            <form className="mt-9 space-y-5" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold">Email address</label>
                <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => { setEmail(event.target.value); setFieldErrors({}); }} aria-invalid={Boolean(fieldErrors.email?.length)} placeholder="you@example.com"
                  className="mt-2.5 w-full rounded-xl border border-[#DDE5DF] bg-white px-4 py-3.5 text-sm text-[#202923] shadow-sm outline-none transition placeholder:text-[#9BA9A0] focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]" />
                <FieldError message={fieldErrors.email?.[0]} />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-sm font-semibold">Password</label>
                <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => { setPassword(event.target.value); setFieldErrors({}); }} aria-invalid={Boolean(fieldErrors.password?.length)}
                  className="mt-2.5 w-full rounded-xl border border-[#DDE5DF] bg-white px-4 py-3.5 text-sm text-[#202923] shadow-sm outline-none transition focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]" />
                <FieldError message={fieldErrors.password?.[0]} />
              </div>
              <FeedbackToast message={error} />
              <button type="submit" disabled={submitting} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#356B45] px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#285638] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356B45] disabled:cursor-not-allowed disabled:opacity-60">
                {submitting ? "Signing in…" : "Sign in"}<PhaseOneIcon name="arrow" className="size-4" />
              </button>
            </form>

            <nav aria-label="Public information" className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#DDE5DF] pt-6 text-xs font-medium text-[#6B756F]">
              <Link className="hover:text-[#356B45]" href="/about">About</Link>
              <Link className="hover:text-[#356B45]" href="/privacy">Privacy Policy</Link>
              <Link className="hover:text-[#356B45]" href="/terms">Terms of Service</Link>
            </nav>
          </div>
        </section>
      </div>
    </main>
  );
}
