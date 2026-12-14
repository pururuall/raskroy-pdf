interface BrandLogoProps {
  height?: number;
  className?: string;
  accentColor?: string;
}

export function BrandLogo({
  height = 18,
  className = '',
  accentColor = 'var(--accent)',
}: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 21 20"
      height={height}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`inline-block shrink-0 ${className}`}
      aria-label="АО Мобиль"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M0 19.99995H8.98795V4.916575L4.09965 0H0V19.99995ZM11.6324 19.99995H20.623475V0H16.5207L11.6324 4.916575V19.99995Z"
        fill={accentColor}
      />
    </svg>
  );
}
