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
  /** Foreign keys: what an embedded select such as `doctor:profiles!fkey(name)` can follow. */
  links: { name: string; columns: string[]; to: string; referenced: string[] }[];
  /** Columns of an enum type, with the values the database takes. */
  enums: Map<string, readonly string[]>;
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

const texts = (type: ts.TypeNode | undefined): string[] => {
  if (!type) return [];
  if (ts.isTupleTypeNode(type)) return type.elements.flatMap((element) => texts(element));
  return ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal) ? [type.literal.text] : [];
};

function readTypes() {
  const file = path.join(root, 'src/integrations/supabase/types.ts');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  const database = source.statements
    .filter(ts.isTypeAliasDeclaration)
    .find((statement) => statement.name.text === 'Database')?.type;
  const schema = member(database, 'public');
  const enums = member(schema, 'Enums');
  const enumOf = (column: ts.TypeElement): readonly string[] | undefined => {
    if (!ts.isPropertySignature(column)) return undefined;
    const [, name] = /\['Enums'\]\['(\w+)'\]/.exec(column.type?.getText(source) ?? '') ?? [];
    const values = name ? member(enums, name) : undefined;
    return values && ts.isUnionTypeNode(values)
      ? values.types.flatMap((type) => texts(type))
      : undefined;
  };

  const tables = new Map<string, TableShape>();
  for (const group of ['Tables', 'Views']) {
    const literal = member(schema, group);
    if (!literal || !ts.isTypeLiteralNode(literal)) continue;
    for (const table of literal.members) {
      const shape = ts.isPropertySignature(table) ? table.type : undefined;
      const row = member(shape, 'Row');
      if (!row || !ts.isTypeLiteralNode(row)) continue;
      const insert = member(shape, 'Insert');
      const relationships = member(shape, 'Relationships');
      tables.set(nameOf(table), {
        links: (relationships && ts.isTupleTypeNode(relationships)
          ? [...relationships.elements]
          : []
        ).map((link) => ({
          name: texts(member(link as ts.TypeNode, 'foreignKeyName'))[0] ?? '',
          columns: texts(member(link as ts.TypeNode, 'columns')),
          to: texts(member(link as ts.TypeNode, 'referencedRelation'))[0] ?? '',
          referenced: texts(member(link as ts.TypeNode, 'referencedColumns')),
        })),
        enums: new Map(
          row.members.flatMap((column) => {
            const values = enumOf(column);
            return values ? [[nameOf(column), values] as const] : [];
          })
        ),
        columns: new Set(row.members.map(nameOf)),
        required: new Set(
          insert && ts.isTypeLiteralNode(insert)
            ? insert.members.filter((m) => !m.questionToken).map(nameOf)
            : []
        ),
      });
    }
  }
  const functions = new Map<string, Set<string>>();
  const literal = member(schema, 'Functions');
  if (literal && ts.isTypeLiteralNode(literal)) {
    for (const fn of literal.members) {
      const name = nameOf(fn);
      const names = functions.get(name) ?? new Set<string>();
      const shape = ts.isPropertySignature(fn) ? fn.type : undefined;
      // An overloaded function is a union of its forms.
      for (const form of shape && ts.isUnionTypeNode(shape) ? shape.types : [shape]) {
        const args = member(form, 'Args');
        if (args && ts.isTypeLiteralNode(args))
          args.members.forEach((arg) => names.add(nameOf(arg)));
      }
      functions.set(name, names);
    }
  }
  return { tables, functions };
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

/**
 * Typed by hand into `types.ts`, so not proof of a live function. They come with
 * 20261113000001 and 20261228_discharge.sql. A caller must handle their absence (PGRST202).
 */
export const FUNCTIONS_NEED_MIGRATION: readonly string[] = [
  'approve_discharge_step',
  'claim_queue_patient',
  'route_queue_patient',
];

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

const COLUMN = /^[a-z_][a-z_0-9]*$/;

/** Splits at the commas that are not inside brackets. */
function splitTop(select: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const char of select) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(part);
      part = '';
    } else part += char;
  }
  return [...parts, part].map((text) => text.trim()).filter(Boolean);
}

/**
 * What PostgREST would refuse in a select: columns that do not exist, and embedded tables that no
 * foreign key, or more than one, leads to.
 */
export function selectProblems(table: string, select: string): string[] {
  const shape = liveSchema.tables.get(table);
  if (!shape) return [`${table}: no such table in the live schema`];

  return splitTop(select).flatMap((part) => {
    const embed = /^(?:\.\.\.)?(?:([\w]+)\s*:\s*)?([\w]+)((?:!\w+)*)\s*\(([\s\S]*)\)$/.exec(part);
    if (!embed) {
      const bare = part.replace(/::\w+$/, '');
      const name = (bare.includes(':') ? bare.slice(bare.indexOf(':') + 1) : bare)
        .split('->')[0]
        .replace(/\.(count|sum|avg|min|max)\(\)$/, '')
        .trim();
      return !COLUMN.test(name) || name === 'count' || shape.columns.has(name)
        ? []
        : [`${table}.${name}: no such column`];
    }

    const [, , target, hints, inner] = embed;
    const hint = hints
      .split('!')
      .filter((word) => word && word !== 'inner' && word !== 'left')
      .at(0);

    // `doctor:doctor_id(name)`: the embed is named by the column that holds the key.
    const byColumn = shape.links.filter((link) => link.columns.includes(target));
    if (!liveSchema.tables.has(target)) {
      if (byColumn.length === 0) return [`${table} → ${target}: no such table or key`];
      return selectProblems(byColumn[0].to, inner);
    }

    const links = [
      ...shape.links.filter((link) => link.to === target),
      ...(liveSchema.tables.get(target)?.links.filter((link) => link.to === table) ?? []),
    ];
    const followed = hint
      ? links.filter((link) => link.name === hint || link.columns.includes(hint))
      : links;
    const names = [...new Set(followed.map((link) => link.name))];
    return [
      ...(names.length === 0
        ? [`${table} → ${target}${hint ? `!${hint}` : ''}: no foreign key leads there`]
        : names.length > 1
          ? [`${table} → ${target}: ${names.length} foreign keys, so the select must name one`]
          : []),
      ...(inner.trim() ? selectProblems(target, inner) : []),
    ];
  });
}

const NOT_A_FILTER = new Set(['select', 'limit', 'offset', 'on_conflict', 'columns']);

/** What the live API would refuse in one REST request. Empty when it would answer. */
export function requestProblems(method: string, url: URL, body?: unknown): string[] {
  const [, name] = /^\/rest\/v1\/(?:rpc\/)?([\w-]+)$/.exec(url.pathname) ?? [];
  if (!name) return [];
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const args = liveSchema.functions.get(name);
    if (!args) return [`${name}(): no such function`];
    return Object.keys((body as object | null) ?? {})
      .filter((key) => !args.has(key))
      .map((key) => `${name}(${key}): no such argument`);
  }

  const shape = liveSchema.tables.get(name);
  if (!shape) return [`${name}: no such table in the live schema`];
  const problems = selectProblems(name, url.searchParams.get('select') ?? '*');
  for (const [key, value] of url.searchParams) {
    if (NOT_A_FILTER.has(key)) continue;
    const columns =
      key === 'order'
        ? value.split(',').map((part) => part.split('.')[0])
        : key === 'or' || key === 'and'
          ? [
              ...value.matchAll(
                /(?:^|[(,])(?:not\.)?(\w+)(?:->>?\w+)*\.(?:not\.)?(?:eq|neq|gte?|lte?|i?like|is|in|cs|cd|ov)\./g
              ),
            ].map((match) => match[1])
          : key.includes('.')
            ? []
            : [key.split('->')[0]];
    for (const column of columns)
      if (COLUMN.test(column) && !shape.columns.has(column))
        problems.push(`${name}.${column}: no such column`);
  }
  if (method === 'POST' || method === 'PATCH') {
    for (const row of Array.isArray(body) ? body : [body ?? {}])
      problems.push(
        ...schemaProblems(
          name,
          row as Record<string, unknown>,
          method === 'POST' ? 'insert' : 'update'
        )
      );
  }
  return [...new Set(problems)];
}
