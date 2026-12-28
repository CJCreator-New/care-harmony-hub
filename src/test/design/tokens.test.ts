import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// @ts-expect-error plain ESM script without types
import { contrastFailures, renderCss } from '../../../scripts/design/tokens.mjs';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const sources = files('src')
  .filter((path) => path.endsWith('.tsx') && !path.includes('.test.'))
  .map((path) => ({ path, lines: readFileSync(path, 'utf8').split('\n') }));

const offenders = (pattern: RegExp, allowed: string[] = []) =>
  sources
    .filter(({ path }) => !allowed.some((name) => path.endsWith(name)))
    .flatMap(({ path, lines }) =>
      lines.flatMap((line, index) =>
        pattern.test(line) ? [`${path}:${index + 1} ${line.trim().slice(0, 100)}`] : []
      )
    );

describe('design tokens', () => {
  it('meet their contrast targets in light, dark and high contrast', () => {
    expect(contrastFailures()).toEqual([]);
  });

  it('match the generated stylesheet (run `npm run tokens:build` after editing tokens.mjs)', () => {
    expect(readFileSync('src/styles/tokens.css', 'utf8')).toBe(renderCss());
  });
});

describe('design system rules', () => {
  // The DICOM viewer keeps its own dark reading-room palette.
  const viewer = ['radiology/DicomViewerModal.tsx'];

  it('uses token colours, not raw palette classes', () => {
    const palette =
      /\b(?:bg|text|border|ring|from|via|to|fill|stroke|divide)-(?:red|rose|green|emerald|lime|yellow|amber|orange|blue|sky|cyan|indigo|teal|purple|violet|fuchsia|pink|gray|slate|zinc|neutral|stone)-\d{2,3}\b/;
    expect(offenders(palette, viewer)).toEqual([]);
  });

  it('keeps text at 12px or larger', () => {
    expect(offenders(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|text-\[0\.[0-6]\d*r?em\]/)).toEqual([]);
  });

  it('uses named layers instead of one-off z-index values', () => {
    expect(offenders(/\bz-\[\d{2,}\]/)).toEqual([]);
  });

  it('never removes the focus ring without a replacement', () => {
    expect(
      offenders(/focus-visible:outline-none(?!.*(?:focus-visible:|has-\[:focus-visible\]))/, [
        'GlobalSearchDialog.tsx',
      ])
    ).toEqual([]);
  });
});
