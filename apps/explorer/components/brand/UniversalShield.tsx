import React from 'react';

interface UniversalShieldProps {
  className?: string;
  size?: number;
  title?: string;
}

export function UniversalShield({
  className = 'shrink-0',
  size = 38,
  title = 'The Aequitas Nexus Foundation Universal Shield',
}: UniversalShieldProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      className={className}
    >
      <title>{title}</title>
      <path
        d="M32 4L54 12V30C54 44.6 44.6 55.4 32 60C19.4 55.4 10 44.6 10 30V12L32 4Z"
        fill="#0F172A"
        stroke="#B48A4E"
        strokeWidth="2.2"
      />
      <path
        d="M17 20L32 28L47 20M17 31L32 39L47 31M22 43L32 49L42 43"
        stroke="#0D9488"
        strokeOpacity="0.45"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 13V49"
        stroke="#B48A4E"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M27 19H37"
        stroke="#B48A4E"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M20 24H44"
        stroke="#F8FAFC"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M20 24L16.5 32.5H23.5L20 24Z"
        stroke="#F8FAFC"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M44 24L40.5 32.5H47.5L44 24Z"
        stroke="#F8FAFC"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle
        cx="32"
        cy="24"
        r="2.4"
        fill="#0D9488"
        stroke="#F8FAFC"
        strokeWidth="1"
      />
    </svg>
  );
}
