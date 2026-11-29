import type { SVGProps } from 'react';

/**
 * Small inline SVG icons. Inline SVG needs no icon library, scales cleanly,
 * and takes its colour from the surrounding text via `currentColor`.
 * All of them are decorative, so they are hidden from screen readers.
 */
type IconProps = SVGProps<SVGSVGElement>;

const base = { 'aria-hidden': true, focusable: false } as const;

/** The app mark: three rising bars under an upward trend arrow. */
export function LogoIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 36 36" width="36" height="36" fill="none" {...base} {...props}>
      <rect x="3" y="24" width="7" height="9" rx="1" fill="currentColor" />
      <rect x="14" y="18" width="7" height="15" rx="1" fill="currentColor" />
      <rect x="25" y="11" width="7" height="22" rx="1" fill="currentColor" />
      <path
        d="M4 17.5 13 9.5l5.5 4.5L28 4.5"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.5 3.5h7.5V11"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" {...base} {...props}>
      <path
        d="M20 12a8 8 0 1 1-2.6-5.9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M20.2 3.4v4.2H16"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" {...base} {...props}>
      <path
        d="m3.5 6 4.5 4.5L12.5 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" {...base} {...props}>
      <path
        d="m2.5 2.5 7 7m0-7-7 7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" {...base} {...props}>
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" {...base} {...props}>
      <path
        d="m2.5 6.2 2.4 2.4 4.6-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Up/down pair shown in sortable column headers. */
export function SortIcon({ sorted, ...props }: IconProps & { sorted: 'asc' | 'desc' | null }) {
  return (
    <svg viewBox="0 0 8 14" width="8" height="14" {...base} {...props}>
      <path
        d="M4 1 7.2 5.5H.8z"
        fill="currentColor"
        opacity={sorted === 'desc' ? 0.35 : 1}
        className={sorted === 'asc' ? 'is-active' : undefined}
      />
      <path
        d="M4 13 .8 8.5h6.4z"
        fill="currentColor"
        opacity={sorted === 'asc' ? 0.35 : 1}
        className={sorted === 'desc' ? 'is-active' : undefined}
      />
    </svg>
  );
}

/** Solid triangle next to a change value: up for gains, down for losses. */
export function TrendIcon({ trend, ...props }: IconProps & { trend: 'up' | 'down' }) {
  return (
    <svg viewBox="0 0 10 9" width="10" height="9" {...base} {...props}>
      <path d={trend === 'up' ? 'M5 0.5 9.5 8.5h-9z' : 'M5 8.5 0.5 0.5h9z'} fill="currentColor" />
    </svg>
  );
}
