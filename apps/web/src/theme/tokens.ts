// Web design tokens (T009). Source list: ./design-tokens.json (copied from the Stitch exports'
// Tailwind config, design/README.md). tailwind.config.ts registers `tailwindTheme`.
import tokens from './design-tokens.json';

type FontSize = { size: number; lineHeight: number; letterSpacing: number; weight: number };

export const colors: Record<string, string> = tokens.colors;
export const radius: Record<string, number> = tokens.radius;
export const spacing: Record<string, number> = tokens.spacing;
export const fontFamily: Record<string, string> = tokens.fontFamily;
export const fontSize: Record<string, FontSize> = tokens.fontSize;
export const motion: Record<string, { ms: number; easing: string }> = tokens.motion;

const px = (n: number) => `${n}px`;
const mapValues = <T, U>(o: Record<string, T>, f: (v: T, k: string) => U): Record<string, U> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]));

export const tailwindTheme = {
  colors: colors,
  borderRadius: mapValues(radius, px),
  spacing: mapValues(spacing, px),
  fontFamily: mapValues(fontFamily, (f, k) => [`"${f}"`, k === 'mono' ? 'monospace' : 'sans-serif']),
  fontSize: mapValues(fontSize, (s) => [
    px(s.size),
    { lineHeight: px(s.lineHeight), letterSpacing: px(s.letterSpacing), fontWeight: String(s.weight) },
  ]),
  transitionDuration: mapValues(motion, (m) => `${m.ms}ms`),
  transitionTimingFunction: mapValues(motion, (m) => m.easing),
};
