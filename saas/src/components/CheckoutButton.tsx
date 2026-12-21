'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface CheckoutButtonProps {
  label?: string;
  className?: string;
  isAuthenticated: boolean;
}

export function CheckoutButton({
  label = 'Upgrade to Pro →',
  className = '',
  isAuthenticated,
}: CheckoutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCheckout() {
    if (!isAuthenticated) {
      router.push('/login?next=/pricing');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/checkout', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };

      if (res.status === 401) {
        router.push('/login?next=/pricing');
        return;
      }

      if (!res.ok || !data.url) {
        setError(data.error || 'Could not start Lemon Squeezy checkout.');
        setLoading(false);
        return;
      }

      window.location.href = data.url;
    } catch {
      setError('Network error while contacting checkout service.');
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleCheckout}
        disabled={loading}
        className={`cursor-pointer rounded-full bg-[#C7F36B] px-5 py-2.5 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        {loading ? 'Creating checkout session...' : label}
      </button>
      {error && (
        <p className="font-mono text-xs text-[#FF647C]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
