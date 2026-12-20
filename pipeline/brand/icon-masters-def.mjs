// icon masters: the 2.5D brand renders of the icons listed in MASTERS (DESIGN.md section 7).
//
// Each master is the icon's own line drawing (docs/design/round2/icons/work/line/icons.mjs, the drawing the flat
// sprite is built from, laid out at stroke GEOM_STROKE) inflated into soft round tubes,
// set on a matte plate whose shape says which family it belongs to, in the round 3 matte material, light rig and
// soft contact shadow of the pawikan render (pipeline/brand/pawikan3_blender.py). One render per theme.
//
//   profiles  disc             indigo (--tayum family: "fits you")
//   hazards   rounded triangle luyang amber, ink glyph (the "problem reported" triangle of the map)
//   rest      rounded square   jade (the turtle's family; the map's place plate)
//   modes     disc             slate, the night mode moon in lamp amber
//
// Colours are sRGB hex before lighting (rasters cannot read CSS variables). They were tuned by eye on the rendered
// contact sheet so the plate reads at the token's tone in each theme; see docs/DECISIONS.md.

// the icons that have a master, and the family (plate and palette) each belongs to
export const MASTERS = {
  'profile-standard': 'profiles', 'profile-wheelchair': 'profiles', 'profile-cane': 'profiles',
  'profile-low-vision': 'profiles', 'profile-ligtas-night': 'profiles',
  bench: 'rest', shade: 'rest', water: 'rest', toilet: 'rest', shelter: 'rest',
  'mode-night': 'modes', 'mode-rain': 'modes', 'mode-flood': 'modes',
  'hazard-blocked-sidewalk': 'hazards', 'hazard-broken-surface': 'hazards', 'hazard-flooding': 'hazards',
  'hazard-construction': 'hazards', 'hazard-light-out': 'hazards', 'hazard-no-curb-ramp': 'hazards',
};

// The drawings place outlines by their outer edge, so the stroke they are laid out at sets where a tube's centre
// runs. Laid out a little heavier than the bold UI stroke (2.25), so the tubes (TUBE in icon_master_blender.py)
// keep the drawing's gaps between parts.
export const GEOM_STROKE = 2.75;

export const THEMES = ['light', 'dark', 'night'];
export const SIZES = [96, 192];         // shipped widths: 96 (48 CSS px at 2x, 96 at 1x), 192 (96 CSS px at 2x)
export const PNG_SIZE = 192;            // the PNG fallback, for browsers without WebP or AVIF
export const RENDER = 384;              // Blender render size (2x the largest shipped size)
export const OUT = 'src/ui/icons/masters';

export const PLATE = { profiles: 'disc', hazards: 'triangle', rest: 'square', modes: 'disc' };

// plate / glyph per theme and family; `accent` overrides the glyph colour for one icon
export const PALETTE = {
  light: {
    profiles: { plate: '#24328A', glyph: '#F6F5EE' },
    hazards: { plate: '#B8862A', glyph: '#22252E' },
    rest: { plate: '#1F6E5E', glyph: '#F6F5EE' },
    modes: { plate: '#2F3A56', glyph: '#F6F5EE' },
    accent: { 'mode-night': '#F5BC4A', 'profile-ligtas-night': '#F5BC4A' },
  },
  dark: {
    profiles: { plate: '#3B49A8', glyph: '#EEF0F6' },
    hazards: { plate: '#B9852A', glyph: '#141A2C' },
    rest: { plate: '#29766A', glyph: '#EEF0F6' },
    modes: { plate: '#34405F', glyph: '#EEF0F6' },
    accent: { 'mode-night': '#FFC062', 'profile-ligtas-night': '#FFC062' },
  },
  night: {
    profiles: { plate: '#2E3A88', glyph: '#DCD7CA' },
    hazards: { plate: '#A27933', glyph: '#10131C' },
    rest: { plate: '#245F56', glyph: '#DCD7CA' },
    modes: { plate: '#323D5C', glyph: '#DCD7CA' },
    accent: { 'mode-night': '#E8AE55', 'profile-ligtas-night': '#E8AE55' },
  },
};

// Layers (by their name in the drawing) drawn as a solid soft slab instead of a tube. Inflated outlines of a bench
// board, a canopy or a figure read as letters at 32 px; solid they read as the object. Layers the drawing itself
// fills (heads, the moon in the shield, the star) are always solid: round ones become soft spheres.
export const SOLID = { bench: ['back', 'seat'], shade: ['canopy'], water: ['drop'], toilet: ['man', 'woman'], 'mode-flood': ['house'], 'hazard-construction': ['cone'], 'hazard-light-out': ['head'] };
// Thinner tubes (a share of the standard radius) where the drawing packs short waves: a tube wider than a crest's
// curve pinches into beads
export const TUBE_SCALE = { 'mode-flood': 0.74, 'hazard-flooding': 0.74, 'hazard-light-out': 0.85 };
// Layers left out of the master: a mark that would vanish into a solid slab of the same colour
export const DROP = { 'hazard-construction': ['band'] };
// Layers that take the accent colour; an accented icon without an entry takes it on every layer
export const ACCENT_PARTS = { 'profile-ligtas-night': ['moon'] };

// byte budgets per shipped file (checked by scripts/check-icons.mjs)
export const BUDGET = { webp96: 3072, webp192: 7168, avif96: 2560, avif192: 4096, png192: 14336 };

export const masterFiles = (id) => Object.fromEntries(THEMES.map((t) => [t, {
  webp96: `${OUT}/${t}/${id}-96.webp`, webp192: `${OUT}/${t}/${id}-192.webp`,
  avif96: `${OUT}/${t}/${id}-96.avif`, avif192: `${OUT}/${t}/${id}-192.avif`,
  png192: `${OUT}/${t}/${id}-192.png`,
}]));
