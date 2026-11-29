import { useId } from 'react';

type BrandVariant = 'full' | 'compact' | 'icon';
type BrandTheme = 'dark' | 'light';

export default function CortexBrandMark({
  variant = 'compact',
  theme = 'dark',
  className = '',
}: {
  variant?: BrandVariant;
  theme?: BrandTheme;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `cortex-brain-grad-${uid}`;
  const isDark = theme === 'dark';

  const svgSize = variant === 'full' ? 68 : variant === 'icon' ? 36 : 42;
  const wordmarkColor = isDark ? '#FFFFFF' : '#102B3F';
  const subtitleColor = isDark ? '#58CDD2' : '#16666B';

  return (
    <span
      className={`cortex-brand-mark cortex-brand-mark--${variant} cortex-brand-mark--${theme}${className ? ` ${className}` : ''}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: variant === 'full' ? '0.9rem' : '0.62rem',
        lineHeight: 1,
      }}
    >
      <svg
        width={svgSize}
        height={svgSize}
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
        style={{ flex: '0 0 auto', display: 'block' }}
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="84" x2="90" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isDark ? '#16666B' : '#102B3F'} />
            <stop offset="52%" stopColor={isDark ? '#58CDD2' : '#16666B'} />
            <stop offset="100%" stopColor={isDark ? '#00F0FF' : '#58CDD2'} />
          </linearGradient>
        </defs>
        {/* Left hemisphere */}
        <path
          d="M45 14C34 14 25 20.5 22.5 29.5C15.8 31.2 11 37.3 11 44.5C11 49.4 13.3 53.8 17 56.6C15.7 59.3 15 62.3 15 65.5C15 73.2 20.8 79.6 28.4 80.5C32.2 84.5 38.2 87 45 87V65.5H31.5C28.7 65.5 26.5 63.3 26.5 60.5C26.5 57.7 28.7 55.5 31.5 55.5H38.5V46.5H27.5C24.7 46.5 22.5 44.3 22.5 41.5C22.5 38.7 24.7 36.5 27.5 36.5H37.5V27.5C37.5 25 39.5 23 42 23H45V14Z"
          fill={`url(#${gradId})`}
        />
        {/* Right hemisphere */}
        <path
          d="M51 14C62 14 71 20.5 73.5 29.5C80.2 31.2 85 37.3 85 44.5C85 49.4 82.7 53.8 79 56.6C80.3 59.3 81 62.3 81 65.5C81 73.2 75.2 79.6 67.6 80.5C63.8 84.5 57.8 87 51 87V65.5H64.5C67.3 65.5 69.5 63.3 69.5 60.5C69.5 57.7 67.3 55.5 64.5 55.5H57.5V46.5H68.5C71.3 46.5 73.5 44.3 73.5 41.5C73.5 38.7 71.3 36.5 68.5 36.5H58.5V27.5C58.5 25 56.5 23 54 23H51V14Z"
          fill={`url(#${gradId})`}
        />
        {/* Central neural bridge + open book base */}
        <path
          d="M44 37H52C54.8 37 57 39.2 57 42V54C57 56.8 54.8 59 52 59H44C41.2 59 39 56.8 39 54V42C39 39.2 41.2 37 44 37Z"
          fill={isDark ? '#0A192F' : '#F7F7F2'}
          stroke={`url(#${gradId})`}
          strokeWidth="3.5"
        />
        <circle cx="48" cy="48" r="4.5" fill={isDark ? '#00F0FF' : '#16666B'} />
        <path
          d="M16 83.5C27.5 80 38.5 82 48 89.5C57.5 82 68.5 80 80 83.5"
          stroke={`url(#${gradId})`}
          strokeWidth="4.2"
          strokeLinecap="round"
        />
      </svg>

      {variant !== 'icon' && (
        <span style={{ display: 'grid', gap: variant === 'full' ? '0.26rem' : '0.16rem', textAlign: 'left' }}>
          <strong
            style={{
              fontFamily: "var(--cortex-font-display, 'Sora', sans-serif)",
              fontSize: variant === 'full' ? '2rem' : '1.22rem',
              fontWeight: 700,
              letterSpacing: '-0.03em',
              color: wordmarkColor,
              lineHeight: 1,
            }}
          >
            Cortéx
          </strong>
          <small
            style={{
              fontFamily: "var(--cortex-font-sans, 'Source Sans 3', sans-serif)",
              fontSize: variant === 'full' ? '0.68rem' : '0.54rem',
              fontWeight: 700,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: subtitleColor,
              lineHeight: 1,
            }}
          >
            INSTITUTO DE APRENDIZAGEM
          </small>
        </span>
      )}
    </span>
  );
}
