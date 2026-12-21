export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <span className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#384C69] bg-[#060B14] shadow-[0_0_16px_rgba(199,243,107,0.14)]">
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M16 4.5A11.5 11.5 0 1 0 26.8 19.9"
          stroke="#F4F7FC"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.92"
        />
        <path
          d="M16 8.3A7.7 7.7 0 1 0 23.2 18.6"
          stroke="#F4F7FC"
          strokeWidth="1.9"
          strokeLinecap="round"
          opacity="0.72"
        />
        <path
          d="M16 12.1A3.9 3.9 0 1 0 19.7 17.3"
          stroke="#F4F7FC"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.58"
        />
        <path d="M16 16L23.5 9.2A10.2 10.2 0 0 1 26.1 15.6L16 16Z" fill="#C7F36B" />
        <circle cx="16" cy="16" r="2.2" fill="#C7F36B" />
      </svg>
    </span>
  );
}
