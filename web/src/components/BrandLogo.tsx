"use client";

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Geometric nested-triangle monogram for SECOND®.
 * Outer equilateral triangle in currentColor + inner vermilion delta.
 */
export default function BrandLogo({
  size = 22,
  className = "transition-transform duration-500 group-hover:rotate-12",
}: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M14 3.2L25.2 23.2H2.8L14 3.2Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path d="M14 11.4L18.6 19.8H9.4L14 11.4Z" fill="#d9432b" />
    </svg>
  );
}
