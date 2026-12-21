'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { loginAction, type AuthActionState } from '@/app/(auth)/actions';

const INITIAL_STATE: AuthActionState = {};

export function LoginForm({
  nextPath,
  callbackError,
}: {
  nextPath: string;
  callbackError?: string;
}) {
  const [state, formAction, pending] = useActionState(loginAction, INITIAL_STATE);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="next" value={nextPath} />

      <div>
        <label
          htmlFor="email"
          className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-[#9BAAC0]"
        >
          Work Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          className="w-full rounded-xl border border-[#384C69] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-[#9BAAC0]"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••"
          className="w-full rounded-xl border border-[#384C69] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
        />
      </div>

      {(state.error || callbackError) && (
        <p
          className="rounded-lg border border-[#FF647C]/40 bg-[#FF647C]/10 px-3 py-2 font-mono text-xs text-[#FF647C]"
          role="alert"
        >
          {state.error || 'Authentication confirmation failed. Please sign in again.'}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-1 w-full cursor-pointer rounded-full bg-[#C7F36B] px-5 py-2.5 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F] disabled:opacity-60"
      >
        {pending ? 'Signing in...' : 'Sign in →'}
      </button>

      <p className="text-center text-xs text-[#9BAAC0]">
        New to New Opening Radar?{' '}
        <Link href="/signup" className="font-semibold text-[#C7F36B] hover:underline">
          Create a free account
        </Link>
      </p>
    </form>
  );
}
