'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { signupAction, type AuthActionState } from '@/app/(auth)/actions';

const INITIAL_STATE: AuthActionState = {};

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signupAction, INITIAL_STATE);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <div>
        <label
          htmlFor="full_name"
          className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-[#9BAAC0]"
        >
          Full Name
        </label>
        <input
          id="full_name"
          name="full_name"
          type="text"
          required
          autoComplete="name"
          placeholder="Alex Rivera"
          className="w-full rounded-xl border border-[#384C69] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
        />
      </div>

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
          Password (min. 8 chars)
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="••••••••"
          className="w-full rounded-xl border border-[#384C69] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
        />
      </div>

      {state.error && (
        <p
          className="rounded-lg border border-[#FF647C]/40 bg-[#FF647C]/10 px-3 py-2 font-mono text-xs text-[#FF647C]"
          role="alert"
        >
          {state.error}
        </p>
      )}

      {state.message && (
        <p
          className="rounded-lg border border-[#42D6A4]/40 bg-[#42D6A4]/10 px-3 py-2 font-mono text-xs text-[#42D6A4]"
          role="status"
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-1 w-full cursor-pointer rounded-full bg-[#C7F36B] px-5 py-2.5 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F] disabled:opacity-60"
      >
        {pending ? 'Creating account...' : 'Create free account →'}
      </button>

      <p className="text-center text-xs text-[#9BAAC0]">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-[#C7F36B] hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
