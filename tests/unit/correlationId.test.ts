import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('correlation id', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.resetModules();
  });

  it('is made once, names the hospital, and stays the same', async () => {
    const { getCorrelationId } = await import('@/utils/correlationId');
    const id = getCorrelationId('h1');
    expect(id).toMatch(/^hosp_h1_[a-z0-9]+_[a-z0-9]+$/);
    expect(getCorrelationId('h2')).toBe(id);
  });

  it('survives a reload of the page', async () => {
    const id = (await import('@/utils/correlationId')).getCorrelationId('h1');
    vi.resetModules();
    expect((await import('@/utils/correlationId')).getCorrelationId()).toBe(id);
  });
});

/** S0-02: extra headers on every request broke the calls to the Edge Functions. */
it('no source file replaces the global fetch', () => {
  const src = join(process.cwd(), 'src');
  const offenders = (readdirSync(src, { recursive: true }) as string[])
    .filter((file) => /\.[tj]sx?$/.test(file) && !/(^|\/)(__tests__|test)\//.test(file))
    .filter((file) =>
      /(window|globalThis|self)\.fetch\s*=(?!=)/.test(readFileSync(join(src, file), 'utf8'))
    );
  expect(offenders).toEqual([]);
});
