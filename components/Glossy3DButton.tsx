'use client';

import React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export type Glossy3DTone =
  | 'blue'
  | 'emerald'
  | 'purple'
  | 'pink'
  | 'amber'
  | 'cyan'
  | 'rose'
  | 'teal'
  | 'indigo'
  | 'lime'
  | 'orange'
  | 'violet'
  | 'sky'
  | 'slate';

const TONE_CLASS_MAP: Record<Glossy3DTone, string> = {
  blue: 'neon-tone-blue',
  emerald: 'neon-tone-emerald',
  purple: 'neon-tone-purple',
  pink: 'neon-tone-pink',
  amber: 'neon-tone-amber',
  cyan: 'neon-tone-cyan',
  rose: 'neon-tone-rose',
  teal: 'neon-tone-teal',
  indigo: 'neon-tone-indigo',
  lime: 'neon-tone-lime',
  orange: 'neon-tone-orange',
  violet: 'neon-tone-violet',
  sky: 'neon-tone-sky',
  slate: 'neon-tone-slate',
};

export interface Glossy3DButtonProps {
  children: React.ReactNode;
  tone?: Glossy3DTone;
  /**
   * When true (default), applies the realistic glossy/translucent 3D finish
   * specifically on mobile/tablet viewports (<= 1023px), preserving desktop styling.
   * Set to false to render the glossy 3D style across all screen sizes.
   */
  mobileOnly?: boolean;
  active?: boolean;
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: React.MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  contentClassName?: string;
}

export function Glossy3DButton({
  children,
  tone = 'blue',
  mobileOnly = true,
  active = false,
  href,
  type = 'button',
  onClick,
  disabled = false,
  title,
  ariaLabel,
  className,
  contentClassName,
}: Glossy3DButtonProps) {
  const toneClass = TONE_CLASS_MAP[tone] || TONE_CLASS_MAP.blue;
  const surfaceClass = mobileOnly ? 'mobile-only-neon-3d' : 'glossy-3d-btn neon-3d-btn';

  const sharedClassName = cn(
    'relative inline-flex items-center justify-center min-h-[44px] rounded-xl font-bold select-none',
    surfaceClass,
    toneClass,
    active && 'neon-3d-btn-active',
    disabled && 'opacity-55 cursor-not-allowed pointer-events-none',
    className
  );

  const innerContent = (
    <>
      <span aria-hidden="true" className="glossy-3d-sheen" />
      <span
        className={cn(
          'relative z-[2] inline-flex items-center justify-center gap-2 w-full',
          contentClassName
        )}
      >
        {children}
      </span>
    </>
  );

  if (href && !disabled) {
    return (
      <Link
        href={href}
        onClick={onClick as React.MouseEventHandler<HTMLAnchorElement> | undefined}
        title={title}
        aria-label={ariaLabel}
        className={sharedClassName}
      >
        {innerContent}
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick as React.MouseEventHandler<HTMLButtonElement> | undefined}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      className={sharedClassName}
    >
      {innerContent}
    </button>
  );
}

export default Glossy3DButton;
