/**
 * `test` with a hospital in it. One hospital per test: its people open their own browsers on the same
 * database, so what one of them saves is what the next one sees.
 */
import { writeFile } from 'node:fs/promises';
import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { Database } from './database';
import { PEOPLE, seedHospital, START, type Person, type Role } from './people';
import { Server } from './server';

export { expect };
export * from './people';
export { AUTHENTICATOR_CODE, PASSWORD } from './server';

const DESKTOP = { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false };
/** These people walk around with a phone. In the `phone` project the others still sit at a desk. */
const ON_A_PHONE: Role[] = ['doctor', 'nurse', 'patient'];

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': 'content-range',
};

export class Hospital {
  private readonly startedAt = Date.now();
  private skipped = 0;
  private readonly contexts: BrowserContext[] = [];
  private readonly faults: string[] = [];
  private isClosing = false;
  private readonly offline = new Set<BrowserContext>();
  private readonly expected: RegExp[] = [];
  private readonly broken = new Set<{ method: string; address: RegExp }>();
  private lost?: { method: string; address: RegExp; happened: boolean };

  readonly db = new Database(() => this.now());
  readonly server = new Server(this.db);

  constructor(
    private readonly browser: Browser,
    private readonly isPhoneProject: boolean
  ) {
    seedHospital(this.db);
  }

  now(): Date {
    return new Date(START.getTime() + (Date.now() - this.startedAt) + this.skipped);
  }

  /** A browser of someone who is not signed in. */
  async visit(address: string, role: Role | null = null): Promise<Page> {
    const phone = this.isPhoneProject && (role === null || ON_A_PHONE.includes(role));
    const context = await this.browser.newContext(phone ? {} : DESKTOP);
    this.contexts.push(context);
    await context.clock.install({ time: this.now() });
    await this.connect(context);
    const page = await context.newPage();
    // An error that nobody catches is a white screen or a dead button for the user.
    const who = role ?? 'visitor';
    page.on('pageerror', (error) => this.faults.push(`${who}: ${error.message}`));
    page.on('console', (line) => {
      // A fetch only fails when its page is left. What the server refuses is recorded over there.
      if (line.type() === 'error' && !/Failed to (load resource|fetch)/.test(line.text()))
        this.faults.push(`${who}: ${line.text()}`);
    });
    await page.goto(address);
    return page;
  }

  /** A browser in which this person has signed in, second factor included. */
  async openAs(who: Role | Person, address = '/dashboard'): Promise<Page> {
    const person = typeof who === 'string' ? PEOPLE[who] : who;
    const page = await this.visit('/robots.txt', person.role);
    const level = ['admin', 'doctor'].includes(person.role) ? 'aal2' : 'aal1';
    await page.evaluate(
      (session) => window.sessionStorage.setItem('sb-stub-auth-token', session),
      JSON.stringify(this.server.session(person.userId, level))
    );
    await page.goto(address);
    return page;
  }

  /** Time passes for everybody: the clocks, the timers in every browser, and what the server sends. */
  async pass(minutes: number) {
    this.skipped += minutes * 60_000;
    await this.server.everyMinute();
    await Promise.all(this.contexts.map((context) => context.clock.fastForward(minutes * 60_000)));
  }

  /**
   * The next request to this address is carried out, but its answer never arrives: what happens on a
   * bad line. The app must not do the work twice when somebody presses the button again.
   */
  loseAnswer(method: string, address: RegExp) {
    this.lost = { method, address, happened: false };
    return this.lost;
  }

  /** Until `repair` is called, the server only answers "error 500" at this address. */
  breakDown(method: string, address: RegExp) {
    const broken = { method, address };
    this.broken.add(broken);
    return { repair: () => void this.broken.delete(broken) };
  }

  /** This person's device loses its connection, or finds it again. */
  async connection(page: Page, state: 'lost' | 'back') {
    const context = page.context();
    if (state === 'lost') this.offline.add(context);
    else this.offline.delete(context);
    await context.setOffline(state === 'lost');
  }

  private async connect(context: BrowserContext) {
    await context.route(/^https:\/\/stub\.supabase\.co\//, async (route) => {
      const request = route.request();
      if (this.offline.has(context)) return route.abort('internetdisconnected');
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const isAsked = (one: { method: string; address: RegExp }) =>
        one.method === request.method() && one.address.test(request.url());
      if ([...this.broken].some(isAsked))
        return route.fulfill({ status: 500, headers: CORS, json: { message: 'broken down' } });
      const headers = request.headers();
      const text = request.postData();
      const reply = await this.server
        .answer(
          request.method(),
          new URL(request.url()),
          (name) => headers[name] ?? '',
          text ? JSON.parse(text) : undefined
        )
        .catch((error: Error) => {
          this.faults.push(error.message);
          return { status: 500, body: { message: error.message }, headers: undefined };
        });
      const { lost } = this;
      if (lost && !lost.happened && isAsked(lost)) {
        lost.happened = true;
        return route.abort('connectionreset');
      }
      const isEmpty = reply.body === undefined || request.method() === 'HEAD';
      await route
        .fulfill({
          status: reply.status,
          contentType: 'application/json',
          headers: { ...CORS, ...reply.headers },
          body: isEmpty ? '' : JSON.stringify(reply.body),
        })
        .catch(() => undefined); // the page went away before the answer came
    });
    await context.routeWebSocket(/stub\.supabase\.co\/realtime/, (socket) => {
      const live = this.server.live((message) => {
        if (!this.isClosing) socket.send(message);
      });
      socket.onMessage((message) => live.receive(String(message)));
      socket.onClose(() => live.stop());
    });
    // Nothing else may leave the machine.
    await context.route(
      (url) => !['stub.supabase.co', '127.0.0.1', 'localhost'].includes(url.hostname),
      (route) => {
        this.faults.push(`Request to ${new URL(route.request().url()).host}`);
        return route.abort();
      }
    );
  }

  /** The app writes this line when something is broken on purpose. Without it the test fails too. */
  expectProblem(line: RegExp) {
    this.expected.push(line);
  }

  /** What the live database would refuse, and errors nobody caught. Empty when all went well. */
  problems(): string[] {
    const all = [...new Set([...this.db.refused, ...this.faults])];
    const missing = this.expected.filter((line) => !all.some((one) => line.test(one)));
    return [
      ...all.filter((one) => !this.expected.some((line) => line.test(one))),
      ...missing.map((line) => `Expected and not seen: ${line}`),
    ];
  }

  async close(info: TestInfo) {
    this.isClosing = true;
    if (info.status !== info.expectedStatus)
      for (const [index, page] of this.contexts.flatMap((context) => context.pages()).entries()) {
        const path = info.outputPath(`screen-${index + 1}`);
        await page.screenshot({ path: `${path}.png` });
        await writeFile(`${path}.yml`, await page.locator('body').ariaSnapshot());
        await info.attach(`screen-${index + 1}`, { path: `${path}.png` });
      }
    await Promise.all(this.contexts.map((context) => context.close()));
  }
}

/** Chooses from a drop-down list. */
export async function choose(
  place: Page | Locator,
  label: string | RegExp,
  option: string | RegExp
) {
  await place.getByRole('combobox', { name: label }).click();
  const page = 'page' in place ? place.page() : place;
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click();
}

export const test = base.extend<{ hospital: Hospital }>({
  hospital: async ({ browser }, use, info) => {
    const hospital = new Hospital(browser, info.project.name === 'phone');
    await use(hospital);
    await hospital.close(info);
    expect(hospital.problems(), 'refused by the database, or an error nobody caught').toEqual([]);
  },
});
