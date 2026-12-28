/**
 * Runs the functions under supabase/functions as they are, against the fake database. Only their
 * surroundings are ours: the clock, the database client, and a network that reaches nothing else.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compileFunction } from 'node:vm';
import { createClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import { build } from 'vite';

const FUNCTIONS = path.resolve('supabase/functions');
const require = createRequire(import.meta.url);

/** Addresses the functions import from, and what they get here. */
const IMPORTS: [RegExp, string][] = [
  [
    /^https:\/\/deno\.land\/std@[^/]+\/http\/server\.ts$/,
    'export const serve = surroundings.serve;',
  ],
  [
    /^https:\/\/esm\.sh\/@supabase\/supabase-js@/,
    'export const createClient = surroundings.createClient;',
  ],
  [/^https:\/\/deno\.land\/x\/zod@/, "export * from 'zod/v3';"],
];

const compiled = new Map<string, Promise<string>>();

async function compile(name: string): Promise<string> {
  const bundles = await build({
    configFile: false,
    envDir: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'deno-imports',
        enforce: 'pre',
        resolveId: (id) => (IMPORTS.some(([address]) => address.test(id)) ? `\0${id}` : null),
        load: (id) => IMPORTS.find(([address]) => address.test(id.slice(1)))?.[1] ?? null,
      },
    ],
    build: {
      ssr: path.join(FUNCTIONS, name, 'index.ts'),
      write: false,
      rollupOptions: { external: ['zod/v3'], output: { format: 'cjs' } },
    },
  });
  if (!('output' in bundles)) throw new Error(`${name} was not compiled`);
  return bundles.output[0].code;
}

type Handler = (request: Request) => Promise<Response> | Response;

/** The handler of one function, or null when there is no such function to deploy. */
export async function loadFunction(
  name: string,
  {
    now,
    fetch,
    complain,
  }: { now: () => Date; fetch: typeof globalThis.fetch; complain: (line: string) => void }
): Promise<Handler | null> {
  if (!/^[\w-]+$/.test(name) || !existsSync(path.join(FUNCTIONS, name, 'index.ts'))) return null;
  if (!compiled.has(name)) compiled.set(name, compile(name));
  const code = await compiled.get(name)!;

  class HospitalDate extends Date {
    constructor(...given: [] | [string | number | Date]) {
      super(...((given.length ? given : [now()]) as [Date]));
    }
    static now = () => now().getTime();
  }
  const settings: Record<string, string> = {
    SUPABASE_URL: 'http://db',
    SUPABASE_ANON_KEY: 'public',
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    PHI_ENCRYPTION_KEY: 'only-for-the-end-to-end-tests',
  };
  let handler: Handler | null = null;
  const surroundings = {
    serve: (given: Handler) => (handler = given),
    createClient: (url: string, key: string, options: SupabaseClientOptions<'public'> = {}) =>
      createClient(url, key, {
        ...options,
        auth: { persistSession: false, autoRefreshToken: false },
        global: { ...options.global, fetch },
      }),
  };
  const deno = { env: { get: (key: string) => settings[key] }, memoryUsage: process.memoryUsage };
  const quiet = () => undefined;
  const console = { log: quiet, info: quiet, debug: quiet, warn: quiet, error: complain };
  const given = {
    surroundings,
    Deno: deno,
    Date: HospitalDate,
    fetch,
    console,
    require,
    exports: {},
  };
  compileFunction(code, Object.keys(given), { filename: `${name}.cjs` })(...Object.values(given));
  return handler;
}

/** What the database takes for the server itself. It ignores the access rules, as the real key does. */
export const SERVICE_KEY = 'the-service-role-of-the-fake-server-only';
