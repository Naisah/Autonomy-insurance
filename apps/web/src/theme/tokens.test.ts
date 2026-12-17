// T009: web and Flutter tokens both match the one source list (design-tokens.json), and no color
// literal appears outside the theme folders.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import tokens from './design-tokens.json';
import { tailwindTheme } from './tokens';

const repo = path.resolve(__dirname, '../../../..');
const dart = readFileSync(path.join(repo, 'packages/dart_shared/lib/theme/tokens.dart'), 'utf8');
const camel = (k: string) => k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

describe('design tokens', () => {
  it('match design/README.md for the headline values', () => {
    expect(tokens.colors).toMatchObject({
      primary: '#D52B1E',
      'primary-hover': '#A81F16',
      'primary-container': '#FFEDEA',
      secondary: '#F2B705',
      'secondary-container': '#FFEFD4',
      surface: '#FAF7F2',
      'surface-card': '#FFFFFF',
      'on-surface': '#4B4B4D',
      'on-surface-strong': '#1B1B1D',
      'on-surface-muted': '#5E5E60',
      outline: '#D9D9DA',
      success: '#15803D',
      warning: '#B45309',
      error: '#BA1A1A',
    });
    expect(tokens.radius).toEqual({ sm: 8, DEFAULT: 16, md: 20, lg: 24, xl: 32, full: 9999 });
    expect(tokens.fontFamily).toMatchObject({ display: 'Hanken Grotesk', body: 'DM Sans', mono: 'DM Mono' });
  });

  it('the Tailwind theme carries every token', () => {
    expect(Object.keys(tailwindTheme.colors)).toEqual(Object.keys(tokens.colors));
    expect(tailwindTheme.borderRadius.DEFAULT).toBe('16px');
    expect(tailwindTheme.fontSize['headline-md']).toEqual(['24px', { lineHeight: '30px', letterSpacing: '-0.4px', fontWeight: '700' }]);
    expect(tailwindTheme.transitionDuration['state-change']).toBe('150ms');
  });

  it('the Flutter tokens equal the source list', () => {
    for (const [k, hex] of Object.entries(tokens.colors)) {
      expect(dart, `color ${k}`).toContain(`static const Color ${camel(k)} = Color(0xFF${hex.slice(1).toUpperCase()});`);
    }
    for (const [k, v] of Object.entries(tokens.radius)) {
      expect(dart, `radius ${k}`).toContain(`static const double ${k === 'DEFAULT' ? 'base' : camel(k)} = ${v};`);
    }
    for (const [k, v] of Object.entries(tokens.spacing)) expect(dart).toContain(`static const double ${camel(k)} = ${v};`);
    for (const [k, v] of Object.entries(tokens.fontFamily)) expect(dart).toContain(`static const String ${camel(k)} = '${v}';`);
    for (const [k, v] of Object.entries(tokens.motion)) expect(dart).toContain(`static const Duration ${camel(k)} = Duration(milliseconds: ${v.ms});`);
    for (const [k, s] of Object.entries(tokens.fontSize)) {
      expect(dart, `text ${k}`).toContain(
        `static const TextStyle ${camel(k)} = TextStyle(fontFamily: '${tokens.fontFamily[k.split('-')[0] as keyof typeof tokens.fontFamily]}', fontSize: ${s.size}, height: ${s.lineHeight}/${s.size}, letterSpacing: ${Number.isInteger(s.letterSpacing) ? s.letterSpacing.toFixed(1) : s.letterSpacing}, fontWeight: FontWeight.w${s.weight});`,
      );
    }
    // No color in the Dart file that is not in the source list.
    const dartHex = [...dart.matchAll(/Color\(0xFF([0-9A-F]{6})\)/g)].map((m) => `#${m[1]}`);
    const allowed = new Set(Object.values(tokens.colors).map((c) => c.toUpperCase()));
    expect(dartHex.filter((h) => !allowed.has(h))).toEqual([]);
  });

  it('no hard-coded color outside the theme folders', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) {
          if (name !== 'theme' && name !== 'node_modules') walk(p);
        } else if (/\.(tsx?|css|dart)$/.test(name) && !name.endsWith('.test.ts')) {
          const text = readFileSync(p, 'utf8');
          if (/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(|Color\(0x/.test(text)) offenders.push(path.relative(repo, p));
        }
      }
    };
    for (const d of ['apps/web/src', 'apps/mobile/lib', 'packages/dart_shared/lib']) walk(path.join(repo, d));
    expect(offenders).toEqual([]);
  });
});
