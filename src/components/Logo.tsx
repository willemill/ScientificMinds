interface LogoProps {
  className?: string;
  size?: number;
}

/**
 * ScientificMinds logo — connected neural/molecular nodes.
 * Uses currentColor so it inherits theme colors.
 */
export function Logo({ className, size = 16 }: LogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Connecting lines (drawn first so nodes sit on top) */}
      <line x1="6" y1="7" x2="18" y2="7" />
      <line x1="6" y1="7" x2="12" y2="17" />
      <line x1="18" y1="7" x2="12" y2="17" />
      <line x1="6" y1="7" x2="12" y2="12" />
      <line x1="18" y1="7" x2="12" y2="12" />
      <line x1="12" y1="17" x2="12" y2="12" />

      {/* Outer nodes */}
      <circle cx="6" cy="7" r="1.8" fill="currentColor" />
      <circle cx="18" cy="7" r="1.8" fill="currentColor" />
      <circle cx="12" cy="17" r="1.8" fill="currentColor" />

      {/* Pulsing center node */}
      <circle cx="12" cy="12" r="2.2" fill="currentColor">
        <animate
          attributeName="opacity"
          values="1;0.4;1"
          dur="2.2s"
          repeatCount="indefinite"
        />
      </circle>
    </svg>
  );
}
