import { useId } from 'react';

interface OumateLogoProps {
  className?: string;
  /** Set false for full-bleed square edges; defaults to Apple-style squircle (rx=115). */
  rounded?: boolean;
}

/**
 * Official OUMate "Deep Ocean" brand mark — faithful vector master
 * matching the approved reference icon (rounded O + U with integrated orbital smile + cyan 4-point star).
 */
export function OumateLogo({ className = 'w-10 h-10', rounded = true }: OumateLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ou-brand-ocean-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#03263D" />
          <stop offset="55%" stopColor="#04334D" />
          <stop offset="100%" stopColor="#075773" />
        </linearGradient>
      </defs>
      <rect
        x="0"
        y="0"
        width="512"
        height="512"
        rx={rounded ? 115 : 0}
        fill={`url(#${gradId})`}
      />
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        d="M161.3 139.6 A102.1 102.4 0 1 1 161.3 344.4 A102.1 102.4 0 1 1 161.3 139.6 Z M161.3 187.2 A52.4 54.5 0 1 0 161.3 296.2 A52.4 54.5 0 1 0 161.3 187.2 Z"
      />
      <path
        fill="#FFFFFF"
        d="M280.3 196.2 A23.8 23.8 0 0 1 327.9 196.2 L327.9 246 C327.9 314.5 400.9 314.5 400.9 246 L400.9 195.8 A24.35 24.35 0 0 1 449.6 195.8 L449.6 256 C449.6 355 362 410.4 246 410.4 C188 410.4 143 386 113.2 352.3 C168 383 276 389 349.1 340.5 C307 328 280.3 298 280.3 255 Z"
      />
      <path
        fill="#00D9EE"
        d="M364.4 83.6 C369.5 111.5 376.5 120.5 399.9 125.9 C376.5 131.3 369.5 140.3 364.4 168.2 C359.3 140.3 352.3 131.3 329 125.9 C352.3 120.5 359.3 111.5 364.4 83.6 Z"
      />
    </svg>
  );
}
