/**
 * An in-memory database behind the same REST interface as the live one. It keeps what is written, and
 * refuses what the live database would refuse: unknown tables, columns, enum values and foreign keys
 * (tests/support/schema.ts), and rows that a person may not read or write (access.ts).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { liveSchema, NEEDS_MIGRATION, requestProblems } from '../../support/schema';
import { AccessRules, TABLES_WITH_RULES, type Caller, type Row } from './access';

export type { Caller, Row } from './access';

export interface Reply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface Change {
  table: string;
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  row: Row;
  old: Row;
}

type Default = (now: string) => unknown;

/** The DEFAULT of each column, from the CREATE TABLE and ADD COLUMN lines of the migrations. */
function readDefaults(): Map<string, Map<string, Default>> {
  const root = path.resolve(import.meta.dirname, '../../../supabase');
  const files = ['migrations', 'pending-migrations'].flatMap((folder) =>
    fs
      .readdirSync(path.join(root, folder))
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .map((name) => path.join(root, folder, name))
  );
  const literal = String.raw`DEFAULT\s+('[^']*'|true|false|-?[\d.]+|now\(\)|CURRENT_TIMESTAMP)`;
  const defaults = new Map<string, Map<string, Default>>();
  const add = (table: string, column: string, value: string) => {
    if (!liveSchema.tables.get(table)?.columns.has(column)) return;
    const columns = defaults.get(table) ?? new Map<string, Default>();
    defaults.set(table, columns);
    if (columns.has(column)) return; // the first definition is the one that made the column
    columns.set(column, (now) => {
      if (/^(now|current)/i.test(value)) return now;
      if (value === "'{}'")
        // An array column and a JSON column have the same text for "empty".
        return ['allergies', 'chronic_conditions'].includes(column) ? [] : {};
      if (value === "'[]'") return [];
      if (value.startsWith("'")) return value.slice(1, -1);
      return JSON.parse(value.toLowerCase());
    });
  };
  for (const file of files) {
    const sql = fs.readFileSync(file, 'utf8');
    for (const [, table, body] of sql.matchAll(
      /CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\)/g
    ))
      for (const line of body.split('\n')) {
        const [, column, value] = new RegExp(`^\\s*(\\w+)\\s.*?${literal}`, 'i').exec(line) ?? [];
        if (column) add(table, column, value);
      }
    for (const [, table, body] of sql.matchAll(
      /ALTER TABLE (?:IF EXISTS )?(?:ONLY )?(?:public\.)?(\w+)\s+([\s\S]*?);/g
    ))
      for (const [, column, value] of body.matchAll(
        new RegExp(`ADD COLUMN (?:IF NOT EXISTS )?(\\w+)\\s+[^,;]*?${literal}`, 'gi')
      ))
        add(table, column, value);
  }
  return defaults;
}

const DEFAULTS = readDefaults();

/** Columns a migration that is not live would add. The live database does not have them. */
const isPending = (table: string, column: string) =>
  table !== 'discharge_workflows' && !!NEEDS_MIGRATION[table]?.includes(column);

// ---------------------------------------------------------------------------------------- select

type Node =
  | { kind: 'all' }
  | { kind: 'column'; name: string; column: string; path: string[] }
  | {
      kind: 'embed';
      name: string;
      table: string;
      many: boolean;
      from: string;
      to: string;
      inner: boolean;
      count: boolean;
      nodes: Node[];
    };

function splitTop(text: string, separator = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let part = '';
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === '(') depth += 1;
    if (!quoted && char === ')') depth -= 1;
    if (char === separator && depth === 0 && !quoted) {
      parts.push(part);
      part = '';
    } else part += char;
  }
  return [...parts, part].map((one) => one.trim()).filter(Boolean);
}

/** `requestProblems` has already refused what cannot be answered, so this only has to read it. */
function parseSelect(table: string, select: string): Node[] {
  return splitTop(select).map((part): Node => {
    if (part === '*') return { kind: 'all' };
    const embed = /^(?:(\w+)\s*:\s*)?(\w+)((?:!\w+)*)\s*\(([\s\S]*)\)$/.exec(part);
    if (!embed) {
      const [, alias, expression] = /^(?:(\w+)\s*:\s*)?([\w>-]+)(?:::\w+)?$/.exec(part) ?? [];
      if (!expression) throw new Error(`The fake database cannot read this select: ${part}`);
      const [column, ...keys] = expression.split(/->>?/);
      return { kind: 'column', name: alias ?? keys.at(-1) ?? column, column, path: keys };
    }
    const [, alias, target, marks, inside] = embed;
    const words = marks.split('!').filter(Boolean);
    const hint = words.find((word) => word !== 'inner' && word !== 'left');
    const own = liveSchema.tables.get(table)!.links;
    const matches = (link: (typeof own)[number]) =>
      !hint || link.name === hint || link.columns.includes(hint);
    const byColumn = own.find((link) => link.columns.includes(target));
    const toOne = liveSchema.tables.has(target)
      ? own.find((link) => link.to === target && matches(link))
      : byColumn;
    const toMany = liveSchema.tables
      .get(target)
      ?.links.find((link) => link.to === table && matches(link));
    const link = toOne ?? toMany!;
    const child = toOne ? toOne.to : target;
    return {
      kind: 'embed',
      name: alias ?? target,
      table: child,
      many: !toOne,
      from: toOne ? link.columns[0] : link.referenced[0],
      to: toOne ? link.referenced[0] : link.columns[0],
      inner: words.includes('inner'),
      count: inside.trim() === 'count',
      nodes: inside.trim() === 'count' ? [] : parseSelect(child, inside),
    };
  });
}

// --------------------------------------------------------------------------------------- filters

const DATE = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d.*)?$/;

/** -1, 0 or 1, or null when one of them is NULL. */
function compare(left: unknown, right: unknown): number | null {
  if (left === null || left === undefined || right === null || right === undefined) return null;
  let [a, b]: [unknown, unknown] = [left, right];
  if (typeof a === 'number' || typeof b === 'number') [a, b] = [Number(a), Number(b)];
  else if (typeof a === 'boolean' || typeof b === 'boolean') [a, b] = [String(a), String(b)];
  else if (DATE.test(String(a)) && DATE.test(String(b)))
    [a, b] = [Date.parse(String(a)), Date.parse(String(b))];
  else [a, b] = [String(a), String(b)];
  return a === b ? 0 : (a as string) < (b as string) ? -1 : 1;
}

const unquote = (text: string) =>
  text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replace(/\\(.)/g, '$1') : text;

/** The pattern of a LIKE: % and * stand for any text, _ for one character, \ escapes. */
function likePattern(text: string, flags: string): RegExp {
  let source = '';
  for (let at = 0; at < text.length; at += 1) {
    const escaped = text[at] === '\\' && at + 1 < text.length;
    const char = escaped ? text[(at += 1)] : text[at];
    if (!escaped && (char === '%' || char === '*')) source += '.*';
    else if (!escaped && char === '_') source += '.';
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`, flags);
}

/** One operator with its value, as PostgREST writes it: `eq.5`, `not.in.(a,b)`, `is.null`. */
function test(value: unknown, expression: string): boolean | null {
  const [, operator, raw] = /^(\w+)\.([\s\S]*)$/.exec(expression) ?? [];
  if (operator === undefined) throw new Error(`The fake database cannot read "${expression}"`);
  const isNull = value === null || value === undefined;
  const order = compare(value, unquote(raw));
  switch (operator) {
    case 'not': {
      const result = test(value, raw);
      return result === null ? null : !result;
    }
    case 'eq':
      return order === null ? null : order === 0;
    case 'neq':
      return order === null ? null : order !== 0;
    case 'gt':
      return order === null ? null : order > 0;
    case 'gte':
      return order === null ? null : order >= 0;
    case 'lt':
      return order === null ? null : order < 0;
    case 'lte':
      return order === null ? null : order <= 0;
    case 'is':
      return raw === 'null' ? isNull : value === (raw === 'true');
    case 'in':
      return isNull
        ? null
        : splitTop(raw.slice(1, -1)).some((one) => compare(value, unquote(one)) === 0);
    case 'like':
      return isNull ? null : likePattern(unquote(raw), 's').test(String(value));
    case 'ilike':
      return isNull ? null : likePattern(unquote(raw), 'is').test(String(value));
    case 'cs':
      if (isNull) return null;
      return raw.startsWith('{') && Array.isArray(value)
        ? splitTop(raw.slice(1, -1)).every((one) => value.includes(unquote(one)))
        : contains(value, JSON.parse(raw));
    default:
      throw new Error(`The fake database does not know the filter "${expression}"`);
  }
}

function contains(value: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted))
    return Array.isArray(value) && wanted.every((one) => value.some((have) => contains(have, one)));
  if (wanted && typeof wanted === 'object')
    return (
      !!value &&
      typeof value === 'object' &&
      Object.entries(wanted).every(([key, one]) => contains((value as Row)[key], one))
    );
  return value === wanted;
}

function valueAt(row: Row, expression: string): unknown {
  const [column, ...keys] = expression.split(/->>?/);
  return keys.reduce<unknown>(
    (value, key) => (value as Row | null | undefined)?.[key] ?? null,
    row[column] ?? null
  );
}

/** `or=(a.eq.1,and(b.is.null,c.gt.2))` */
function testGroup(row: Row, kind: 'or' | 'and', text: string): boolean {
  const results = splitTop(text.replace(/^\(([\s\S]*)\)$/, '$1')).map((part) => {
    const [, group, inner] = /^(and|or)(\([\s\S]*\))$/.exec(part) ?? [];
    if (group) return testGroup(row, group as 'or' | 'and', inner);
    const [, column, expression] = /^([\w>-]+)\.([\s\S]*)$/.exec(part)!;
    return test(valueAt(row, column), expression) === true;
  });
  return kind === 'or' ? results.some(Boolean) : results.every(Boolean);
}

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

type Filter = [key: string, value: string];

const passes = (row: Row, filters: Filter[]): boolean =>
  filters.every(([key, value]) =>
    key === 'or' || key === 'and'
      ? testGroup(row, key, value)
      : test(valueAt(row, key), value) === true
  );

function sorted(rows: Row[], order: string | null): Row[] {
  if (!order) return rows;
  const keys = splitTop(order).map((part) => {
    const [column, ...words] = part.split('.');
    const descending = words.includes('desc');
    return {
      column,
      descending,
      nullsFirst: words.includes('nullsfirst') || (descending && !words.includes('nullslast')),
    };
  });
  return [...rows].sort((a, b) => {
    for (const { column, descending, nullsFirst } of keys) {
      const [left, right] = [valueAt(a, column), valueAt(b, column)];
      if (left === null || right === null) {
        if (left === right) continue;
        return (left === null) === nullsFirst ? -1 : 1;
      }
      const result = compare(left, right) ?? 0;
      if (result !== 0) return descending ? -result : result;
    }
    return 0;
  });
}

// -------------------------------------------------------------------------------------- database

const OPTIONAL_AFTER_20261228 = 'discharge_workflows.admission_id: required';

export class Database {
  private readonly tables = new Map<string, Row[]>();
  private readonly listeners = new Set<(change: Change) => void>();
  private readonly rules = new AccessRules({ rows: (table) => this.rows(table) });
  /** Everything the live database would have refused, or changed nothing for. A test fails on it. */
  readonly refused: string[] = [];

  constructor(readonly now: () => Date) {}

  /** The stored rows themselves, to read in a test. */
  rows(table: string): Row[] {
    if (!liveSchema.tables.has(table)) throw new Error(`No table ${table} in the live schema`);
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }

  find(table: string, where: Row): Row[] {
    const unknown = Object.keys(where).filter(
      (key) => !liveSchema.tables.get(table)?.columns.has(key)
    );
    if (unknown.length) throw new Error(`${table} has no column ${unknown.join(', ')}`);
    return this.rows(table).filter((row) =>
      Object.entries(where).every(([column, value]) => (row[column] ?? null) === value)
    );
  }

  /** Puts a row in place before a test starts. The checks of an insert, without access rules. */
  seed(table: string, row: Row): Row {
    const problems = this.problemsWith(table, row, 'POST');
    if (problems.length) throw new Error(`Seed refused: ${problems.join('; ')}`);
    return this.store(table, row);
  }

  onChange(listener: (change: Change) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  canRead(table: string, row: Row, caller: Caller) {
    return this.rules.allows('SELECT', table, row, caller, 'using');
  }

  /** One realtime filter, such as `recipient_id=eq.<id>`. */
  matches(row: Row, filter: string): boolean {
    const [, column, expression] = /^(\w+)=([\s\S]*)$/.exec(filter) ?? [];
    return test(row[column], expression) === true;
  }

  private problemsWith(table: string, body: unknown, method: 'POST' | 'PATCH') {
    const enums = liveSchema.tables.get(table)?.enums;
    return [
      ...requestProblems(method, new URL(`http://db/rest/v1/${table}`), body),
      ...[body].flat().flatMap((row) =>
        Object.entries((row ?? {}) as Row).flatMap(([column, value]) => {
          const allowed = enums?.get(column);
          return allowed && value !== null && value !== undefined && !allowed.includes(`${value}`)
            ? [`${table}.${column}: "${String(value)}" is not one of ${allowed.join(', ')}`]
            : [];
        })
      ),
    ].filter((problem) => !problem.startsWith(OPTIONAL_AFTER_20261228));
  }

  private store(table: string, values: Row): Row {
    const now = this.now().toISOString();
    const row: Row = {};
    for (const column of liveSchema.tables.get(table)!.columns)
      if (!isPending(table, column)) row[column] = null;
    for (const [column, value] of DEFAULTS.get(table) ?? [])
      if (!isPending(table, column)) row[column] = value(now);
    if ('id' in row) row.id = randomUUID();
    for (const column of ['created_at', 'updated_at']) if (column in row) row[column] = now;
    for (const [column, value] of Object.entries(values))
      if (value !== undefined) row[column] = value;
    this.rows(table).push(row);
    this.tell({ table, type: 'INSERT', row, old: {} });
    return row;
  }

  private change(table: string, row: Row, values: Row) {
    const old = { ...row };
    Object.assign(row, values);
    if ('updated_at' in row && !('updated_at' in values)) row.updated_at = this.now().toISOString();
    this.tell({ table, type: 'UPDATE', row, old });
  }

  private tell(change: Change) {
    for (const listener of this.listeners) listener(structuredClone(change));
  }

  private project(row: Row, nodes: Node[], params: Filter[], caller: Caller): Row | null {
    const result: Row = {};
    for (const node of nodes) {
      if (node.kind === 'all') Object.assign(result, structuredClone(row));
      else if (node.kind === 'column')
        result[node.name] = structuredClone(valueAt(row, [node.column, ...node.path].join('->')));
      else {
        const mine = params.flatMap(([key, value]): Filter[] =>
          key.startsWith(`${node.name}.`) || key.startsWith(`${node.table}.`)
            ? [[key.slice(key.indexOf('.') + 1), value]]
            : []
        );
        const own = (name: string) => mine.find(([key]) => key === name)?.[1] ?? null;
        const filters = mine.filter(([key]) => !NOT_FILTERS.has(key) && !key.includes('.'));
        const found = this.rows(node.table).filter(
          (child) =>
            (row[node.from] ?? null) !== null &&
            child[node.to] === row[node.from] &&
            this.canRead(node.table, child, caller) &&
            passes(child, filters)
        );
        const children = sorted(found, own('order'))
          .slice(0, Number(own('limit') ?? Infinity))
          .flatMap((child) => this.project(child, node.nodes, mine, caller) ?? []);
        if (node.inner && children.length === 0) return null;
        if (node.count) result[node.name] = [{ count: children.length }];
        else result[node.name] = node.many ? children : (children[0] ?? null);
      }
    }
    return result;
  }

  private refuse(status: number, code: string, message: string, note = message): Reply {
    this.refused.push(note);
    return { status, body: { code, message, details: null, hint: null } };
  }

  /** Answers one request to /rest/v1/<table>. */
  rest(
    method: string,
    url: URL,
    header: (name: string) => string,
    body: unknown,
    caller: Caller
  ): Reply {
    const table = url.pathname.split('/').pop()!;
    const writes = method === 'POST' || method === 'PATCH';
    const problems = [
      ...requestProblems(method, url, body),
      ...(writes && liveSchema.tables.has(table) ? this.problemsWith(table, body, method) : []),
    ].filter((problem) => !problem.startsWith(OPTIONAL_AFTER_20261228));
    if (problems.length) return this.refuse(400, 'PGRST204', [...new Set(problems)].join('; '));
    const missing = writes && [body].flat().flatMap((row) => Object.keys(row ?? {}));
    const absent = missing && missing.find((column) => isPending(table, column));
    // Not live yet, and the code knows it. It has to cope, so the refusal is no failure by itself.
    if (absent)
      return {
        status: 400,
        body: { code: 'PGRST204', message: `No column ${absent} in ${table}` },
      };
    if (caller !== 'service' && !TABLES_WITH_RULES.has(table))
      return this.refuse(403, '42501', `${table}: the suite has no access rule for this table`);

    const params = [...url.searchParams];
    const own = params.filter(
      ([key]) => !NOT_FILTERS.has(key) && (!key.includes('.') || key.includes('->'))
    );
    const nodes = parseSelect(table, url.searchParams.get('select') ?? '*');
    const prefer = header('prefer');
    const wantsRows = prefer.includes('return=representation');
    const wantsOne = header('accept').includes('vnd.pgrst.object');
    const who = caller === 'service' ? 'the service role' : this.roleOf(caller.userId);
    const breaksRule = `new row violates row-level security policy for table "${table}"`;

    const answer = (rows: Row[], status: number, total = rows.length): Reply => {
      if (wantsOne && rows.length !== 1)
        return {
          status: 406,
          body: {
            code: 'PGRST116',
            details: `The result contains ${rows.length} rows`,
            hint: null,
            message: 'Cannot coerce the result to a single JSON object',
          },
        };
      const range = rows.length ? `0-${rows.length - 1}` : '*';
      return {
        status,
        body: wantsOne ? rows[0] : rows,
        headers: { 'content-range': `${range}/${prefer.includes('count=') ? total : '*'}` },
      };
    };
    const show = (rows: Row[]) =>
      rows.map((row) => this.project(row, nodes, params, caller)).filter((row) => row !== null);

    if (method === 'GET' || method === 'HEAD') {
      const rows = sorted(
        this.rows(table).filter((row) => passes(row, own) && this.canRead(table, row, caller)),
        url.searchParams.get('order')
      );
      const shown = show(rows);
      const skip = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      return answer(shown.slice(skip, skip + limit), 200, shown.length);
    }

    if (method === 'POST') {
      const saved: Row[] = [];
      for (const values of [body].flat() as Row[]) {
        const keys = (url.searchParams.get('on_conflict') ?? 'id').split(',');
        const twin = keys.every((key) => (values[key] ?? null) !== null)
          ? this.rows(table).find((row) => keys.every((key) => row[key] === values[key]))
          : undefined;
        if (twin && prefer.includes('resolution=ignore-duplicates')) continue;
        if (twin && prefer.includes('resolution=merge-duplicates')) {
          if (!this.rules.allows('UPDATE', table, twin, caller, 'using'))
            return this.refuse(
              403,
              '42501',
              breaksRule,
              `${table}: ${who} may not update this row`
            );
          this.change(table, twin, values);
          saved.push(twin);
          continue;
        }
        if (twin)
          return {
            status: 409,
            body: {
              code: '23505',
              message: `duplicate key value violates unique constraint "${table}_pkey"`,
              details: null,
              hint: null,
            },
          };
        if (!this.rules.allows('INSERT', table, values, caller, 'check'))
          return this.refuse(403, '42501', breaksRule, `${table}: ${who} may not add this row`);
        const row = this.store(table, values);
        if (wantsRows && !this.canRead(table, row, caller)) {
          this.rows(table).splice(this.rows(table).indexOf(row), 1);
          return this.refuse(
            403,
            '42501',
            breaksRule,
            `${table}: ${who} may add this row but not read it, so an insert with .select() fails`
          );
        }
        saved.push(row);
      }
      return wantsRows ? answer(show(saved), 201) : { status: 201 };
    }

    if (method === 'PATCH' || method === 'DELETE') {
      const command = method === 'PATCH' ? 'UPDATE' : 'DELETE';
      if (own.length === 0)
        return this.refuse(400, '21000', `${table}: ${command} without a filter`);
      const wanted = this.rows(table).filter((row) => passes(row, own));
      const allowed = wanted.filter(
        (row) =>
          this.canRead(table, row, caller) &&
          this.rules.allows(command, table, row, caller, 'using')
      );
      // Live, this answers "no rows" and no error. The person would think that it was saved.
      if (allowed.length < wanted.length)
        this.refused.push(`${table}: ${who} may not ${command.toLowerCase()} this row`);
      if (method === 'PATCH') {
        const values = body as Row;
        const bad = allowed.some(
          (row) => !this.rules.allows('UPDATE', table, { ...row, ...values }, caller, 'check')
        );
        if (bad)
          return this.refuse(
            403,
            '42501',
            breaksRule,
            `${table}: ${who} may not change this row to these values`
          );
        for (const row of allowed) this.change(table, row, values);
      } else {
        for (const row of allowed) {
          this.rows(table).splice(this.rows(table).indexOf(row), 1);
          this.tell({ table, type: 'DELETE', row: {}, old: row });
        }
      }
      return wantsRows ? answer(show(allowed), 200) : { status: 204 };
    }
    return this.refuse(405, 'PGRST117', `${method} ${table}`);
  }

  private roleOf(userId: string | null) {
    const role = this.find('user_roles', { user_id: userId })[0]?.role;
    return role ? `the ${String(role)}` : 'a visitor';
  }
}
