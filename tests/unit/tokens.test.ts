import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const tokensCss = fs.readFileSync(path.join(ROOT, 'design/tokens.css'), 'utf8');
const kitCss = fs.readFileSync(path.join(ROOT, 'design/kit.css'), 'utf8');

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractThemeTokens(css: string, theme: 'dark' | 'dim' | 'light'): Record<string, string> {
  const clean = stripComments(css);
  const re = new RegExp(`data-theme="${theme}"[\\s\\S]*?\\{([\\s\\S]*?)\\}`, 'm');
  const match = clean.match(re);
  if (!match) return {};
  const map: Record<string, string> = {};
  for (const line of match[1]!.split('\n')) {
    const kv = line.match(/(--tsm-[a-z0-9-]+)\s*:\s*([^;]+);/);
    if (kv) map[kv[1]!] = kv[2]!.trim();
  }
  return map;
}

describe('Design kit & token guards', () => {
  it('kit.css contains zero raw color literals', () => {
    const clean = stripComments(kitCss);
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(clean).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch)\s*\(/i);
    expect(clean).not.toMatch(/:\s*(?:white|black|red|blue|green|gray|grey)\s*;/i);
  });

  it('all three themes declare complete semantic color tokens', () => {
    const required = [
      '--tsm-canvas',
      '--tsm-surface',
      '--tsm-elevated',
      '--tsm-hover',
      '--tsm-ink',
      '--tsm-ink-sec',
      '--tsm-ink-inverse',
      '--tsm-border',
      '--tsm-border-ctrl',
      '--tsm-accent',
      '--tsm-accent-hover',
      '--tsm-accent-text',
      '--tsm-accent-wash',
      '--tsm-success',
      '--tsm-success-wash',
      '--tsm-warn',
      '--tsm-warn-wash',
      '--tsm-danger',
      '--tsm-danger-wash',
    ];

    for (const theme of ['dark', 'dim', 'light'] as const) {
      const tokens = extractThemeTokens(tokensCss, theme);
      for (const name of required) {
        expect(tokens[name], `${theme} missing ${name}`).toBeTruthy();
      }
    }
  });

  it('every theme meets WCAG AA text (>=4.5:1) and control border (>=3.0:1) floors', () => {
    for (const theme of ['dark', 'dim', 'light'] as const) {
      const t = extractThemeTokens(tokensCss, theme);
      const surface = theme === 'light' ? t['--tsm-elevated']! : t['--tsm-surface']!;
      expect(contrastRatio(t['--tsm-ink']!, surface), `${theme} ink`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-ink-sec']!, surface), `${theme} ink-sec`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-border-ctrl']!, surface), `${theme} border-ctrl`).toBeGreaterThanOrEqual(3.0);
      expect(contrastRatio(t['--tsm-ink-inverse']!, t['--tsm-accent']!), `${theme} accent btn`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-accent-text']!, surface), `${theme} accent text`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-accent-text']!, t['--tsm-accent-wash']!), `${theme} accent wash`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-danger']!, surface), `${theme} danger`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--tsm-danger']!, t['--tsm-danger-wash']!), `${theme} danger wash`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('enforces root overflow-wrap, zero-specificity reset, and native dialog reset', () => {
    const clean = stripComments(kitCss);
    expect(clean).toMatch(/:where\(\.tsm-root/);
    expect(clean).toMatch(/\.tsm-root\s*\{[\s\S]*?overflow-wrap:\s*anywhere;/);
    expect(clean).toMatch(/\.tsm-dialog\s*\{[\s\S]*?margin:\s*auto;/);
    expect(clean).toMatch(/\.tsm-dialog\s*\{[\s\S]*?text-align:\s*left;/);
    expect(clean).toMatch(/\.tsm-dialog\s*\{[\s\S]*?white-space:\s*normal;/);
    expect(clean).toMatch(/\.tsm-btn-danger\s*\{[\s\S]*?border-color:\s*var\(--tsm-danger\);/);
  });

  it('never uses chrome.storage.sync and keeps every TS/TSX file in src/ & tests/ <= 300 lines', () => {
    const syncOffenders: string[] = [];
    const oversizeOffenders: string[] = [];

    function walk(dir: string, checkSync: boolean) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, checkSync);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const rel = path.relative(ROOT, full);
          const content = fs.readFileSync(full, 'utf8');
          if (checkSync) {
            const codeOnly = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
            if (/storage\.sync/.test(codeOnly)) syncOffenders.push(rel);
          }
          const lines = content.split('\n').length;
          if (lines > 300) oversizeOffenders.push(`${rel} (${lines} lines)`);
        }
      }
    }

    walk(path.join(ROOT, 'src'), true);
    walk(path.join(ROOT, 'tests'), false);
    expect(syncOffenders).toEqual([]);
    expect(oversizeOffenders).toEqual([]);
  });
});
