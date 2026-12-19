import type { Hazard } from './rules';

// The 2.5D report-category masters (DESIGN.md §7): one render per theme, AVIF then WebP then PNG. Only the URLs are
// bundled; the browser downloads the one picture the current theme shows (the others are display: none).
const files = import.meta.glob('../ui/icons/masters/*/hazard-*-192.{avif,webp,png}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const THEMES = ['light', 'dark', 'night'] as const;
const FORMATS = { avif: 'avif', webp: 'webp', png: 'png' } as const;
const url = (theme: string, hazard: Hazard, ext: string) =>
  files[`../ui/icons/masters/${theme}/hazard-${hazard.replaceAll('_', '-')}-192.${ext}`];

/** The report's kind as a soft-volume amber triangle, 96 px. Decorative: the kind is always named in words beside it. */
export function HazardArt({ hazard }: { hazard: Hazard }) {
  return (
    <span className="rp-art" aria-hidden="true">
      {THEMES.map((theme) => {
        const png = url(theme, hazard, FORMATS.png);
        if (!png) return null;
        return (
          <picture key={theme} data-art-theme={theme}>
            <source type="image/avif" srcSet={url(theme, hazard, FORMATS.avif)} />
            <source type="image/webp" srcSet={url(theme, hazard, FORMATS.webp)} />
            <img src={png} alt="" width={96} height={96} loading="lazy" decoding="async" />
          </picture>
        );
      })}
    </span>
  );
}
