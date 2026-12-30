import type { BankCode, CardBrand } from '@bianchi-finance/shared';
import { makeStyles, tokens } from '@fluentui/react-components';
import { useId } from 'react';

const useStyles = makeStyles({
  logoLockup: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  logoWordmark: {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: '4px',
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif",
    fontSize: '16px',
    lineHeight: '20px',
    letterSpacing: '-0.2px',
  },
  brandBianchi: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightBold,
  },
  brandFinance: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  logoStack: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalXS,
  },
  logoSubtitle: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

export interface BianchiFinanceMarkProps {
  size?: number;
  variant?: 'light' | 'dark';
}

/**
 * Canonical Fluent Cube symbol for Bianchi Finance (docs/DESIGN.md — immutable SVG geometry).
 * Uses React useId() so multiple inline instances never collide on <defs> IDs.
 */
export function BianchiFinanceMark({ size = 30, variant = 'light' }: BianchiFinanceMarkProps) {
  const uid = useId().replace(/:/g, '');
  const isDark = variant === 'dark';

  const spineStops = isDark ? ['#4BE8AC', '#16C784', '#09734B'] : ['#3FE0A2', '#16C784', '#09734B'];
  const lowerStops = isDark ? ['#0B7E53', '#16C784', '#38E2A1'] : ['#0B7E53', '#14B87A', '#2CD997'];
  const upperStops = isDark ? ['#78F7C7', '#28DD98', '#16C784'] : ['#69F2BE', '#24D692', '#16C784'];
  const overlapStart = isDark ? '#B0FBE0' : '#A3F9D8';
  const overlapOpacityStart = isDark ? '0.48' : '0.46';
  const overlapOpacityEnd = isDark ? '0.1' : '0.08';
  const shadowColor = isDark ? '#032E1E' : '#043D28';
  const shadowOpacity = isDark ? '0.4' : '0.34';

  const spineId = `bf-spine-${uid}`;
  const lowerId = `bf-lower-${uid}`;
  const upperId = `bf-upper-${uid}`;
  const overlapId = `bf-overlap-${uid}`;
  const shadowId = `bf-shadow-${uid}`;
  const lowerClipId = `bf-clip-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label="Bianchi Finance"
    >
      <defs>
        <linearGradient id={spineId} x1="24" y1="16" x2="66" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={spineStops[0]} />
          <stop offset="48%" stopColor={spineStops[1]} />
          <stop offset="100%" stopColor={spineStops[2]} />
        </linearGradient>
        <linearGradient id={lowerId} x1="26" y1="56" x2="104" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={lowerStops[0]} />
          <stop offset="52%" stopColor={lowerStops[1]} />
          <stop offset="100%" stopColor={lowerStops[2]} />
        </linearGradient>
        <linearGradient id={upperId} x1="26" y1="16" x2="100" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={upperStops[0]} />
          <stop offset="50%" stopColor={upperStops[1]} />
          <stop offset="100%" stopColor={upperStops[2]} />
        </linearGradient>
        <linearGradient id={overlapId} x1="30" y1="54" x2="78" y2="70" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={overlapStart} stopOpacity={overlapOpacityStart} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity={overlapOpacityEnd} />
        </linearGradient>
        <linearGradient id={shadowId} x1="56" y1="58" x2="64" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={shadowColor} stopOpacity={shadowOpacity} />
          <stop offset="100%" stopColor={shadowColor} stopOpacity="0" />
        </linearGradient>
        <clipPath id={lowerClipId}>
          <path d="M 24 68 C 24 58.5 32.5 52 41.8 54.4 L 91.5 67.2 C 99 69.1 104 75.8 104 83.6 C 104 91.4 99 98.1 91.5 100.1 L 41.8 112.4 C 32.5 114.7 24 108.1 24 98.6 Z" />
        </clipPath>
      </defs>

      <path
        d="M 24 30 C 24 20.5 33.5 14 43 16.2 L 54 18.8 C 61 20.4 66 26.6 66 33.8 L 66 94.2 C 66 101.4 61 107.6 54 109.2 L 43 111.8 C 33.5 114 24 107.5 24 98 Z"
        fill={`url(#${spineId})`}
      />
      <path
        d="M 24 68 C 24 58.5 32.5 52 41.8 54.4 L 91.5 67.2 C 99 69.1 104 75.8 104 83.6 C 104 91.4 99 98.1 91.5 100.1 L 41.8 112.4 C 32.5 114.7 24 108.1 24 98.6 Z"
        fill={`url(#${lowerId})`}
      />
      <g clipPath={`url(#${lowerClipId})`}>
        <path
          d="M 24 34 C 24 24.4 32.5 17.8 41.8 20.1 L 88.2 31.6 C 95.6 33.5 100.5 40.1 100.5 47.8 C 100.5 55.5 95.6 62.1 88.2 64.1 L 41.8 76.8 C 32.5 79.3 24 72.7 24 63.1 Z"
          fill={`url(#${shadowId})`}
        />
      </g>
      <path
        d="M 24 30 C 24 20.4 32.5 13.8 41.8 16.1 L 88.2 27.6 C 95.6 29.5 100.5 36.1 100.5 43.8 C 100.5 51.5 95.6 58.1 88.2 60.1 L 41.8 72.8 C 32.5 75.3 24 68.7 24 59.1 Z"
        fill={`url(#${upperId})`}
        fillOpacity="0.94"
      />
      <g clipPath={`url(#${lowerClipId})`}>
        <path
          d="M 24 30 C 24 20.4 32.5 13.8 41.8 16.1 L 88.2 27.6 C 95.6 29.5 100.5 36.1 100.5 43.8 C 100.5 51.5 95.6 58.1 88.2 60.1 L 41.8 72.8 C 32.5 75.3 24 68.7 24 59.1 Z"
          fill={`url(#${overlapId})`}
        />
      </g>
    </svg>
  );
}

export interface BianchiFinanceLogoProps {
  variant?: 'light' | 'dark';
  layout?: 'compact' | 'stacked';
  markSize?: number;
}

export function BianchiFinanceLogo({ variant = 'light', layout = 'compact', markSize = 28 }: BianchiFinanceLogoProps) {
  const styles = useStyles();

  if (layout === 'stacked') {
    return (
      <div className={styles.logoStack}>
        <BianchiFinanceMark size={markSize} variant={variant} />
        <span className={styles.logoWordmark}>
          <span className={styles.brandBianchi}>Bianchi</span>
          <span className={styles.brandFinance}>Finance</span>
        </span>
        <span className={styles.logoSubtitle}>Gestão financeira pessoal</span>
      </div>
    );
  }

  return (
    <span className={styles.logoLockup}>
      <BianchiFinanceMark size={markSize} variant={variant} />
      <span className={styles.logoWordmark}>
        <span className={styles.brandBianchi}>Bianchi</span>
        <span className={styles.brandFinance}>Finance</span>
      </span>
    </span>
  );
}

interface LogoProps {
  size?: number;
}

export function BankLogo({ bankCode, size = 28 }: LogoProps & { bankCode: BankCode }) {
  const commonStyle = {
    width: size,
    height: size,
    borderRadius: 6,
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  switch (bankCode) {
    case 'nubank':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#820AD1" />
            <path
              d="M8 22V12.8C8 10.7 9.7 9 11.8 9C13.9 9 15.6 10.7 15.6 12.8V22H13.3V12.8C13.3 11.9 12.6 11.2 11.8 11.2C11 11.2 10.3 11.9 10.3 12.8V22H8ZM16.4 22V12.8C16.4 10.7 18.1 9 20.2 9C22.3 9 24 10.7 24 12.8V22H21.7V12.8C21.7 11.9 21 11.2 20.2 11.2C19.4 11.2 18.7 11.9 18.7 12.8V22H16.4Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    case 'itau':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#EC7000" />
            <rect x="4" y="4" width="24" height="24" rx="5" fill="#003399" />
            <path
              d="M10.5 11H12.8V21H10.5V11ZM14.8 12.5H17.1V14.2H18.8V16H17.1V19C17.1 19.6 17.4 19.9 18.1 19.9H18.8V21.5H17.5C15.8 21.5 14.8 20.6 14.8 19V12.5ZM20.5 14.2H22.7V21H20.5V14.2Z"
              fill="#FFCC00"
            />
          </svg>
        </span>
      );
    case 'bradesco':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#CC092F" />
            <path
              d="M9 19.5C9 14.5 12.5 10.5 17.5 10.5C20.5 10.5 23 12 24 14.2C22 13.1 19.2 13 17 14.2C14.8 15.4 13.5 17.7 13.5 20.2H10.5C9.5 20.2 9 19.9 9 19.5Z"
              fill="#FFFFFF"
            />
            <path d="M15.8 16.5V22H18.2V16.5H15.8ZM19.8 16.5V22H22.2V16.5H19.8Z" fill="#FFFFFF" />
          </svg>
        </span>
      );
    case 'bb':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#FFEF00" />
            <path d="M16 6L24 11L16 16L8 11L16 6Z" fill="#0038A8" />
            <path d="M16 16L24 21L16 26L8 21L16 16Z" fill="#0038A8" />
          </svg>
        </span>
      );
    case 'santander':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#EC0000" />
            <path
              d="M16 8C14.5 10.5 14 12.2 15.4 14.2C16.8 16.1 16.4 17.8 14.8 19.5C13.1 18 12.5 15.8 13.8 13.5C11.4 14.8 10 17.2 10 19.5C10 22.5 12.7 24.5 16 24.5C19.3 24.5 22 22.5 22 19.5C22 16.8 20.1 14.8 18.2 13.1C16.8 11.8 16.4 10.1 16 8Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    case 'caixa':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#005CA9" />
            <path d="M9 10H15L19 16L15 22H9L13 16L9 10Z" fill="#FFFFFF" />
            <path d="M17 10H23L19 16L23 22H17L13 16L17 10Z" fill="#F39200" />
          </svg>
        </span>
      );
    case 'inter':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#FF7A00" />
            <circle cx="16" cy="10.5" r="2.1" fill="#FFFFFF" />
            <rect x="14.2" y="14" width="3.6" height="9.5" rx="1.8" fill="#FFFFFF" />
          </svg>
        </span>
      );
    case 'btg':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#001E62" />
            <path
              d="M7.5 11.5H13.2C15 11.5 16 12.4 16 13.8C16 14.8 15.4 15.5 14.4 15.8C15.6 16.1 16.3 16.9 16.3 18.1C16.3 19.7 15.1 20.7 13.1 20.7H7.5V11.5ZM18.5 11.5H24.5V13.4H22.6V20.7H20.4V13.4H18.5V11.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    case 'c6':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#181818" />
            <path
              d="M15.2 13.2C14.5 12.5 13.6 12.2 12.6 12.2C10.7 12.2 9.4 13.6 9.4 16C9.4 18.4 10.7 19.8 12.6 19.8C13.7 19.8 14.6 19.4 15.2 18.6L16.6 19.9C15.6 21.1 14.2 21.7 12.5 21.7C9.4 21.7 7.3 19.4 7.3 16C7.3 12.6 9.5 10.3 12.6 10.3C14.3 10.3 15.6 10.9 16.5 12L15.2 13.2ZM21.2 10.5C23.4 10.5 24.8 11.9 24.8 14.1C24.8 16.2 23.4 17.6 21.4 17.6C20.2 17.6 19.4 17.1 19 16.4V17.4C19 19 19.8 19.8 21.2 19.8C22.2 19.8 23 19.4 23.6 18.8L24.6 20.3C23.7 21.2 22.5 21.7 21.1 21.7C18.5 21.7 17 20 17 17.1V15.4C17 12.3 18.6 10.5 21.2 10.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    case 'cash':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#107C10" />
            <rect x="6.5" y="10" width="19" height="12" rx="2" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="16" cy="16" r="3" fill="#FFFFFF" />
          </svg>
        </span>
      );
    default:
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="7" fill="#0B7A50" />
            <path
              d="M16 7L24 11.5V13H8V11.5L16 7ZM9.5 15H12V21H9.5V15ZM14.75 15H17.25V21H14.75V15ZM20 15H22.5V21H20V15ZM7.5 22.5H24.5V24.5H7.5V22.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
  }
}

export function CardBrandLogo({ brand, size = 28 }: LogoProps & { brand: CardBrand }) {
  const width = Math.round(size * 1.45);
  const commonStyle = {
    width,
    height: size,
    borderRadius: 5,
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  switch (brand) {
    case 'mastercard':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#1F1F1F" />
            <circle cx="16.5" cy="14" r="7.5" fill="#EB001B" />
            <circle cx="25.5" cy="14" r="7.5" fill="#F79E1B" fillOpacity="0.9" />
          </svg>
        </span>
      );
    case 'visa':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#1A1F71" />
            <path
              d="M10.5 9.5L14 18.5H16.2L19.8 9.5H17.4L15.2 15.6L13 9.5H10.5ZM20.8 9.5L19.2 18.5H21.4L23 9.5H20.8ZM27.3 9.3C25.3 9.3 23.9 10.4 23.9 11.9C23.9 13.1 24.9 13.7 25.8 14.1C26.7 14.5 27 14.8 27 15.2C27 15.8 26.3 16.1 25.6 16.1C24.7 16.1 24.1 15.9 23.5 15.6L23.1 17.5C23.8 17.8 24.7 18 25.6 18C27.8 18 29.2 16.9 29.2 15.3C29.2 14.1 28.4 13.5 27.3 13C26.5 12.6 26.1 12.3 26.1 11.9C26.1 11.4 26.6 11.1 27.3 11.1C28 11.1 28.6 11.3 29 11.5L29.4 9.7C28.8 9.5 28.1 9.3 27.3 9.3Z"
              fill="#FFFFFF"
            />
            <rect x="6" y="22.5" width="30" height="2.2" rx="1" fill="#F7B600" />
          </svg>
        </span>
      );
    case 'elo':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#111111" />
            <circle cx="13" cy="14" r="4.5" stroke="#FFCB05" strokeWidth="2.4" />
            <rect x="20.5" y="8" width="2.5" height="11.5" rx="1.2" fill="#00A4E0" />
            <circle cx="29" cy="14" r="4.5" stroke="#EF4123" strokeWidth="2.4" />
          </svg>
        </span>
      );
    case 'amex':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#006FCF" />
            <path
              d="M9.5 18.5L13 9.5H15.5L19 18.5H16.6L15.9 16.5H12.6L11.9 18.5H9.5ZM13.2 14.6H15.3L14.25 11.7L13.2 14.6ZM20.5 18.5V9.5H23.7L25.6 15.2L27.5 9.5H30.7V18.5H28.5V12.3L26.5 18.5H24.7L22.7 12.3V18.5H20.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    case 'hipercard':
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#B31B1B" />
            <path
              d="M10 10H13V13.2H16.5V10H19.5V18H16.5V15.4H13V18H10V10ZM22 10H25V18H22V10ZM27.5 10H32V12.2H30V18H27.5V10Z"
              fill="#FFFFFF"
            />
          </svg>
        </span>
      );
    default:
      return (
        <span style={commonStyle} aria-hidden="true">
          <svg width={width} height={size} viewBox="0 0 42 28" fill="none">
            <rect width="42" height="28" rx="5" fill="#424242" />
            <rect x="6" y="8.5" width="30" height="4" fill="#A1A1A1" />
            <rect x="6" y="17" width="12" height="3" rx="1" fill="#E0E0E0" />
          </svg>
        </span>
      );
  }
}
