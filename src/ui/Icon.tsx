import type { CSSProperties } from 'react';
import spriteUrl from './icons/sprite.svg?url';

/** The forms of an icon in the sprite (src/ui/icons/manifest.json `forms`). */
const PREFIX = { line: 'i', bold: 'ib', tint: 'it', duo: 'id' } as const;

export type IconWeight = 'regular' | 'bold';
/** `line`: one colour. `tint`: the secondary part in `--icon-tint` (row tiles). `duo`: bottom navigation and feature tiles. */
export type IconVariant = 'line' | 'tint' | 'duo';

type Props = {
  name: string;
  /**
   * Size in CSS px at the default text size. It is set in rem, so it grows with the text setting
   * (`html[data-text]`). Leave it out to follow `--icon` from the surrounding CSS.
   */
  size?: number;
  /** `bold` beside bold labels; 16 px icons are bold by default. */
  weight?: IconWeight;
  variant?: IconVariant;
  /** The accessible name, only when the icon is the only name of its control. Otherwise the icon is hidden from assistive tech. */
  label?: string;
  className?: string;
};

/**
 * A LANDAS icon from the sprite, drawn in `currentColor`. Decorative by default; pass `label` when the icon is the only
 * name of its control. The rendered size comes from `.icon { width: var(--icon) }` (rem, so it follows the text
 * setting); the width and height attributes are only a fallback before the stylesheet loads.
 */
export function Icon({ name, size, weight, variant = 'line', label, className }: Props) {
  const bold = weight ? weight === 'bold' : size !== undefined && size <= 16;
  const form = variant === 'duo' ? 'duo' : variant === 'tint' ? 'tint' : bold ? 'bold' : 'line';
  const box = variant === 'duo' ? 16 : 24;
  const style = (size === undefined ? undefined : { '--icon': `${size / 16}rem` }) as CSSProperties | undefined;
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      style={style}
      width={size ?? 24}
      height={size ?? 24}
      viewBox={`0 0 ${box} ${box}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <use href={`${spriteUrl}#${PREFIX[form]}-${name}`} />
    </svg>
  );
}
