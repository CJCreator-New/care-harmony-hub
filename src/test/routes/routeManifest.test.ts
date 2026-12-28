import { describe, expect, it } from 'vitest';
import { flatRouteManifest } from '@/config/routeManifest';
import { protectedRoutes, publicRoutes, redirectRoutes } from '@/routes/routeDefinitions';

describe('route manifest contract', () => {
  it('defines unique hrefs for every manifest entry', () => {
    const hrefs = flatRouteManifest.map((route) => route.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('keeps fixed admin navigation routes available', () => {
    const protectedPaths = protectedRoutes.map((route) => route.path);
    const redirectPaths = redirectRoutes.map((route) => route.path);
    const manifestHrefs = flatRouteManifest.map((route) => route.href);

    expect(protectedPaths).toContain('/integration/workflow');
    expect(redirectPaths).toContain('/workflow');
    expect(redirectPaths).toContain('/administration');
    expect(redirectPaths).toContain('/nurse/protocols');
    expect(manifestHrefs).not.toContain('/nurse/protocols');
  });

  it('hides business and pharmacy routes from doctor and nurse sidebars', () => {
    const pharmacy = flatRouteManifest.find((route) => route.href === '/pharmacy');
    const billing = flatRouteManifest.find((route) => route.href === '/billing');
    const reports = flatRouteManifest.find((route) => route.href === '/reports');

    expect(pharmacy?.allowedRoles).not.toContain('doctor');
    expect(pharmacy?.allowedRoles).not.toContain('nurse');
    expect(billing?.allowedRoles).not.toContain('doctor');
    expect(billing?.allowedRoles).not.toContain('nurse');
    expect(reports?.allowedRoles).not.toContain('doctor');
    expect(reports?.allowedRoles).not.toContain('nurse');
  });

  it('lists every page in the menu, unless the page is opened from another one', () => {
    const openedFromAnotherPage = ['/patients/:id', '/consultations/:id'];
    const listed = new Set(flatRouteManifest.map((route) => route.href));
    const missing = protectedRoutes
      .map((route) => route.path)
      .filter((path) => !listed.has(path) && !openedFromAnotherPage.includes(path));
    expect(missing).toEqual([]);
  });

  it('sends every retired address to a page that exists', () => {
    const paths = new Set([...protectedRoutes, ...publicRoutes].map((route) => route.path));
    const targets = redirectRoutes.map(
      (route) => (route.element as { props: { to: string } }).props.to
    );
    const known = (to: string) =>
      paths.has(to) || redirectRoutes.some((route) => route.path === to);
    expect(targets.filter((to) => !known(to))).toEqual([]);
  });
});
