/**
 * What the live database accepts, read from the generated types
 * (`src/integrations/supabase/types.ts`). The migrations cannot rebuild the live
 * schema (see supabase/baseline), so the generated types are the best record of it.
 *
 * Use `schemaProblems(table, payload)` on anything the app writes. It names columns
 * that do not exist, required columns that are missing, and values a CHECK refuses.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export interface TableShape {
  columns: Set<string>;
  /** Columns an insert must have. */
  required: Set<string>;
}

const root = path.resolve(import.meta.dirname, '../..');

const nameOf = (member: ts.TypeElement) =>
  member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))
    ? member.name.text
    : '';

function member(type: ts.TypeNode | undefined, name: string): ts.TypeNode | undefined {
  if (!type || !ts.isTypeLiteralNode(type)) return undefined;
  const found = type.members.find((m) => nameOf(m) === name);
  return found && ts.isPropertySignature(found) ? found.type : undefined;
}

function readTypes() {
  const file = path.join(root, 'src/integrations/supabase/types.ts');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  const database = source.statements
    .filter(ts.isTypeAliasDeclaration)
    .find((statement) => statement.name.text === 'Database')?.type;
  const schema = member(database, 'public');

  const tables = new Map<string, TableShape>();
  for (const group of ['Tables', 'Views']) {
    const literal = member(schema, group);
    if (!literal || !ts.isTypeLiteralNode(literal)) continue;
    for (const table of literal.members) {
      const shape = ts.isPropertySignature(table) ? table.type : undefined;
      const row = member(shape, 'Row');
      if (!row || !ts.isTypeLiteralNode(row)) continue;
      const insert = member(shape, 'Insert');
      tables.set(nameOf(table), {
        columns: new Set(row.members.map(nameOf)),
        required: new Set(
          insert && ts.isTypeLiteralNode(insert)
            ? insert.members.filter((m) => !m.questionToken).map(nameOf)
            : []
        ),
      });
    }
  }
  const functions = member(schema, 'Functions');
  return {
    tables,
    functions: new Set(
      functions && ts.isTypeLiteralNode(functions) ? functions.members.map(nameOf) : []
    ),
  };
}

export const liveSchema = readTypes();

/**
 * Columns that a migration in this repository adds, which the generated types did not
 * have yet when they were last made. Code may use them, and must say so clearly on
 * screen when they are missing. Remove a line once `types.ts` is regenerated.
 */
export const NEEDS_MIGRATION: Record<string, readonly string[]> = {
  // supabase/migrations/20261113000001_adr_0012_0015_flow_optimization.sql
  patient_queue: ['emergency_bypass'],
  patients: ['is_identity_verified', 'identity_verified_at', 'identity_verified_by'],
  discharge_workflows: [
    'doctor_signed',
    'pharmacy_cleared',
    'billing_cleared',
    'staging_started_at',
  ],
};

for (const [table, columns] of Object.entries(NEEDS_MIGRATION)) {
  for (const column of columns) liveSchema.tables.get(table)?.columns.add(column);
}

/** Values that CHECK constraints allow. The generated types do not carry these, so each names its source. */
export const ALLOWED_VALUES: Record<string, Record<string, readonly string[]>> = {
  // supabase/migrations/20260204000011_misc.sql
  lab_orders: {
    status: ['pending', 'sample_collected', 'in_progress', 'completed', 'cancelled'],
  },
};

export function schemaProblems(
  table: string,
  payload: Record<string, unknown>,
  operation: 'insert' | 'update' = 'insert'
): string[] {
  const shape = liveSchema.tables.get(table);
  if (!shape) return [`${table}: no such table in the live schema`];
  const sent = Object.keys(payload).filter((key) => payload[key] !== undefined);
  return [
    ...sent
      .filter((column) => !shape.columns.has(column))
      .map((column) => `${table}.${column}: no such column`),
    ...(operation === 'insert'
      ? [...shape.required]
          .filter((column) => payload[column] === undefined || payload[column] === null)
          .map((column) => `${table}.${column}: required, but missing`)
      : []),
    ...sent
      .filter((column) => {
        const allowed = ALLOWED_VALUES[table]?.[column];
        return allowed && !allowed.includes(String(payload[column]));
      })
      .map((column) => `${table}.${column}: "${String(payload[column])}" is refused by a CHECK`),
  ];
}
