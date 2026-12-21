'use client';

import { useActionState } from 'react';
import { updateProfileAction, type ProfileActionState } from './actions';

const INITIAL_STATE: ProfileActionState = {};

export function ProfileForm({ initialFullName }: { initialFullName: string }) {
  const [state, formAction, pending] = useActionState(
    updateProfileAction,
    INITIAL_STATE
  );

  return (
    <form action={formAction} className="mt-5 flex flex-col gap-4">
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
          defaultValue={initialFullName}
          required
          maxLength={120}
          placeholder="Your full name"
          className="w-full rounded-xl border border-[#384C69] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
        />
      </div>

      {state.error && (
        <p className="font-mono text-xs text-[#FF647C]" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="font-mono text-xs text-[#42D6A4]" role="status">
          {state.success}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          className="cursor-pointer rounded-full bg-[#C7F36B] px-5 py-2.5 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F] disabled:opacity-60"
        >
          {pending ? 'Saving...' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
