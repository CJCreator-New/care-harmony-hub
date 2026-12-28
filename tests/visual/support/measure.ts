import type { Page } from '@playwright/test';

/** Records every layout shift the browser reports, from first paint on. */
export async function recordLayoutShifts(page: Page) {
  await page.addInitScript(() => {
    const shifts: { value: number; sources: string[] }[] = [];
    (window as unknown as { __shifts: typeof shifts }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
        sources: { node: Element | null }[];
      }[]) {
        if (entry.hadRecentInput) continue;
        shifts.push({
          value: entry.value,
          sources: entry.sources.map(({ node }) =>
            node instanceof Element
              ? `${node.tagName.toLowerCase()}.${String(node.className).slice(0, 60)}`
              : 'text'
          ),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

export async function layoutShiftScore(page: Page) {
  const shifts = await page.evaluate(
    () => (window as unknown as { __shifts: { value: number; sources: string[] }[] }).__shifts
  );
  return {
    score: shifts.reduce((sum, shift) => sum + shift.value, 0),
    worst: [...shifts].sort((a, b) => b.value - a.value)[0],
  };
}

/** What pokes out of the page sideways, ignoring regions that scroll on their own. */
export function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrolls = (element: Element | null): boolean =>
      !!element &&
      element !== document.body &&
      element !== document.documentElement &&
      (/(auto|scroll|hidden|clip)/.test(getComputedStyle(element).overflowX) ||
        scrolls(element.parentElement));
    return {
      excess: document.documentElement.scrollWidth - width,
      offenders: [...document.querySelectorAll('body *')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.right > width + 1 &&
            box.left < width &&
            !scrolls(element.parentElement)
          );
        })
        .slice(0, 5)
        .map(
          (element) =>
            `${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 40)}"`
        ),
    };
  });
}

/** Text cut off by its own box where no ellipsis, line clamp or scroll makes that deliberate. */
export function clippedText(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('main *, header *, nav *, [role="dialog"] *')]
      .filter((element) => {
        const hasOwnText = [...element.childNodes].some(
          (node) => node.nodeType === 3 && node.textContent?.trim()
        );
        if (!hasOwnText || element.closest('.sr-only, [aria-hidden="true"]')) return false;
        const style = getComputedStyle(element);
        if (style.display === 'inline' || style.visibility === 'hidden') return false;
        const clips = /hidden|clip/.test(`${style.overflowX} ${style.overflowY}`);
        const deliberate = style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none';
        return (
          clips &&
          !deliberate &&
          (element.scrollWidth > element.clientWidth + 1 ||
            element.scrollHeight > element.clientHeight + 2)
        );
      })
      .slice(0, 5)
      .map(
        (element) =>
          `${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 40)}"`
      )
  );
}

export interface FocusStop {
  name: string;
  visible: boolean;
  covered: boolean;
  contrast: number;
}

/** Tabs through the page and reports how each stop shows focus. */
export async function tabThrough(page: Page, limit = 60) {
  const stops: FocusStop[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < limit; index += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(async () => {
      // Scrolling and the skip link's slide-in must finish before anything is measured.
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      let last = '';
      for (let still = 0, frames = 0; still < 3 && frames < 60; frames += 1) {
        await frame();
        const box = document.activeElement?.getBoundingClientRect();
        const now = `${box?.left},${box?.top}`;
        still = now === last ? still + 1 : 0;
        last = now;
      }
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return null;
      const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
      const luminance = ([r, g, b]: number[]) => {
        const channel = (value: number) => {
          const unit = value / 255;
          return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      };
      const backdrop = (node: Element | null): number[] => {
        if (!node) return [255, 255, 255];
        const color = parse(getComputedStyle(node).backgroundColor);
        return color.length === 3 || color[3] === 1
          ? color.slice(0, 3)
          : backdrop(node.parentElement);
      };
      const after = getComputedStyle(element, '::after');
      const own = getComputedStyle(element);
      const drawn = (style: CSSStyleDeclaration) =>
        style.outlineStyle !== 'none' &&
        parseFloat(style.outlineWidth) >= 2 &&
        parse(style.outlineColor)[3] !== 0;
      const ring = drawn(own) ? own : drawn(after) ? after : null;
      const outside = ring && parseFloat(ring.outlineOffset) >= 0 ? element.parentElement : element;
      const [light, dark] = ring
        ? [luminance(parse(ring.outlineColor)), luminance(backdrop(outside))].sort((a, b) => b - a)
        : [0, 0];
      const box = element.getBoundingClientRect();
      // A tall scroll region can run past the fold: judge the part that is on screen.
      const [top, bottom] = [Math.max(box.top, 0), Math.min(box.bottom, innerHeight)];
      const [left, right] = [Math.max(box.left, 0), Math.min(box.right, innerWidth)];
      const points = [0.25, 0.5, 0.75].flatMap((x) =>
        [0.25, 0.5, 0.75].map((y) => [left + (right - left) * x, top + (bottom - top) * y])
      );
      const reachable = points.filter(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return (
          top &&
          (element.contains(top) ||
            top.contains(element) ||
            top.closest('label')?.control === element)
        );
      });
      const path: string[] = [];
      for (let node: Element | null = element; node; node = node.parentElement)
        path.push(String([...(node.parentElement?.children ?? [])].indexOf(node)));
      return {
        id: path.join('/'),
        name: `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}"`,
        visible: !!ring || !!element.closest('.has-\\[\\:focus-visible\\]\\:border-primary'),
        covered: box.width > 0 && reachable.length === 0,
        contrast: ring ? (light + 0.05) / (dark + 0.05) : 0,
      };
    });
    if (!stop) break;
    const { id, ...rest } = stop;
    if (seen.has(id)) break;
    seen.add(id);
    stops.push(rest);
  }
  return stops;
}
