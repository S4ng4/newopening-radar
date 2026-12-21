import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';
import { LoginForm } from './LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const nextPath = params.next || '/dashboard';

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
          Welcome back
        </h1>
        <p className="mt-1 text-sm text-[#9BAAC0]">
          Sign in to access your saved radars, monitored venues, and live US filings.
        </p>

        <LoginForm nextPath={nextPath} callbackError={params.error} />
      </div>
    </main>
  );
}
