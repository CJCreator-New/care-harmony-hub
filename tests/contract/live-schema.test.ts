/**
 * The app may only ask the database for things it has.
 *
 * Reads, filters, writes and function calls are read from the source and compared
 * with the generated types. A failure here is a screen that would fail for a user.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { schemaProblems } from '../support/schema';
import { scanForDrift } from '../support/schemaScan';

const root = path.resolve(import.meta.dirname, '../..');
const list = (dir: string) =>
  scanForDrift(root, [dir]).map(({ file, line, problem }) => `${file}:${line} ${problem}`);

/**
 * Server functions that ask for things the live database does not have, so parts of them cannot
 * work. Nothing in this repository calls them. Repair one before you call it, then remove its line.
 */
const UNUSED_AND_BROKEN = [
  'analytics-engine',
  'audit-logger',
  'billing-reconciliation',
  'census-reports',
  'clinical-pharmacy',
  'drug-interaction-check',
  'fhir-integration',
  'lab-automation',
  'lab-critical-values',
  'monitoring',
  'optimize-queue',
  'predict-deterioration',
  'telemedicine',
];

/** Names of server functions that the app calls, however the call is written. */
function calledFunctions(): Set<string> {
  const known = fs
    .readdirSync(path.join(root, 'supabase/functions'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name);
  const files = (fs.readdirSync(path.join(root, 'src'), { recursive: true }) as string[]).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.|(^|\/)test\//.test(file)
  );
  const code = files.map((file) => fs.readFileSync(path.join(root, 'src', file), 'utf8'));
  const text = code
    .filter((source) => /functions\s*\.invoke|functions\/v1/.test(source))
    .join('\n');
  return new Set(known.filter((name) => new RegExp(`['"\`/]${name}['"\`?]`).test(text)));
}

describe('the app and the live database agree', () => {
  it('src asks only for tables, columns and functions that exist', () => {
    expect(list('src')).toEqual([]);
  });

  it('server functions do too, except those on the list, and the app calls none of the list', () => {
    const broken = new Set(
      scanForDrift(root, ['supabase/functions']).map(({ file }) => file.split('/')[2])
    );
    expect([...broken].sort()).toEqual(UNUSED_AND_BROKEN);
    expect(UNUSED_AND_BROKEN.filter((name) => calledFunctions().has(name))).toEqual([]);
  });
});

describe('the check itself', () => {
  it('names a wrong column, a missing required column and a refused value', () => {
    expect(schemaProblems('vital_signs', { patient_id: 'p1', systolic_bp: 120 })).toEqual([
      'vital_signs.systolic_bp: no such column',
    ]);
    expect(schemaProblems('lab_orders', { status: 'ordered' }, 'update')).toEqual([
      'lab_orders.status: "ordered" is refused by a CHECK',
    ]);
    expect(schemaProblems('payments', { amount: 100 }).join()).toMatch(/payments\.\w+: required/);
    expect(schemaProblems('no_such_table', {})).toHaveLength(1);
  });
});
