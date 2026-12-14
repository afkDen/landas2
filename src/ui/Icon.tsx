import spriteUrl from './icons/sprite.svg?url';

/**
 * A LANDAS glyph (DESIGN.md §6) from the icons sprite, drawn in `currentColor`. Decorative by default; pass `label`
 * when the icon is the only name of its control.
 */
export function Icon({ name, size = 24, label, className }: { name: string; size?: 16 | 20 | 24 | 32; label?: string; className?: string }) {
  const id = size === 16 ? `i16-${name}` : `i-${name}`;
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <use href={`${spriteUrl}#${id}`} />
    </svg>
  );
}
