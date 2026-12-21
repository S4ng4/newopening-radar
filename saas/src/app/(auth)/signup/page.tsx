import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';
import { SignupForm } from './SignupForm';

export default function SignupPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#263449] bg-[#111A2C]/95 p-7 shadow-2xl">
        <Link href="/" className="inline-flex items-center gap-3">
          <BrandMark />
          <span className="text-sm font-bold tracking-[0.08em] uppercase">
            NEW OPENING <em className="not-italic text-[#C7F36B]">RADAR</em>
          </span>
        </Link>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#F4F7FC]">
          Start tracking pre-opening signals
        </h1>
        <p className="mt-1 text-sm text-[#9BAAC0]">
          Create your account to save territory radars and track upcoming hospitality venues.
        </p>

        <SignupForm />
      </div>
    </main>
  );
}
