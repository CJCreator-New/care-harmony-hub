/**
 * A small in-memory stand-in for the Supabase tables of the pharmacy tests. It applies the
 * filters of an update, so a conditional update that matches nothing returns nothing, as live.
 */
import { schemaProblems } from '../support/schema';

type Row = Record<string, any>;
type Write = {
  table: string;
  operation: 'insert' | 'update' | 'delete';
  payload: Row;
  matched: number;
};

export const db = {
  tables: {} as Record<string, Row[]>,
  writes: [] as Write[],
  /** Runs before every statement: change a row to play a colleague, or return an error. */
  before: null as
    | null
    | ((step: {
        table: string;
        operation: string;
        payload?: Row;
        nth: number;
      }) => { message: string } | void),
  count: {} as Record<string, number>,
  rpc: null as null | ((name: string) => { data: unknown; error: { message: string } | null }),
};

export function resetDb(tables: Record<string, Row[]>) {
  db.tables = structuredClone(tables);
  db.writes = [];
  db.before = null;
  db.count = {};
  db.rpc = null;
}

/** Everything written that the live tables would refuse. */
export const refusedWrites = () =>
  db.writes.flatMap(({ table, operation, payload }) =>
    operation === 'delete' ? [] : schemaProblems(table, payload, operation)
  );

export const row = (table: string, id: string) => db.tables[table].find((one) => one.id === id)!;

let nextId = 1;

class Query implements PromiseLike<{ data: any; error: any; count: number | null }> {
  private filters: ((one: Row) => boolean)[] = [];
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private payload: Row | Row[] = {};
  private returns = false;
  private shape: 'many' | 'one' | 'maybe' = 'many';
  private sort: { column: string; ascending: boolean } | null = null;
  private skip = 0;
  private max = Infinity;
  constructor(private table: string) {}

  select(columns = '') {
    this.returns = true;
    // Rows bring their own `items`. An inner join leaves out the ones without.
    if (columns.includes('!inner')) this.filters.push((one) => one.items?.length > 0);
    return this;
  }
  insert(payload: Row | Row[]) {
    this.operation = 'insert';
    this.payload = payload;
    return this;
  }
  update(payload: Row) {
    this.operation = 'update';
    this.payload = payload;
    return this;
  }
  delete() {
    this.operation = 'delete';
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((one) => one[column] === value);
    return this;
  }
  neq(column: string, value: unknown) {
    this.filters.push((one) => one[column] !== value);
    return this;
  }
  is(column: string, value: unknown) {
    this.filters.push((one) => (one[column] ?? null) === value);
    return this;
  }
  gte(column: string, value: string) {
    this.filters.push((one) => (one[column] ?? '') >= value);
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((one) => values.includes(one[column]));
    return this;
  }
  /** `column.ilike.%text%` and `column.in.(a,b)`, with commas between them. */
  or(filter: string) {
    const parts = [...filter.matchAll(/(\w+)\.(?:ilike\.([^,]*)|in\.\(([^)]*)\))/g)];
    this.filters.push((one) =>
      parts.some(([, column, pattern, list]) =>
        list !== undefined
          ? list.split(',').includes(one[column])
          : new RegExp(pattern.replaceAll('%', '.*'), 'i').test(one[column] ?? '')
      )
    );
    return this;
  }
  order(column: string, { ascending = true } = {}) {
    this.sort ??= { column, ascending };
    return this;
  }
  range(from: number, to: number) {
    this.skip = from;
    this.max = to - from + 1;
    return this;
  }
  limit(max: number) {
    this.max = max;
    return this;
  }
  single() {
    this.shape = 'one';
    return this;
  }
  maybeSingle() {
    this.shape = 'maybe';
    return this;
  }

  private run() {
    const key = `${this.table}.${this.operation}`;
    const nth = (db.count[key] = (db.count[key] ?? 0) + 1);
    const failed = db.before?.({
      table: this.table,
      operation: this.operation,
      payload: this.payload as Row,
      nth,
    });
    if (failed) return { data: null, error: failed, count: null };

    const rows = (db.tables[this.table] ??= []);
    let hit = rows.filter((one) => this.filters.every((test) => test(one)));
    if (this.operation === 'insert') {
      hit = [this.payload].flat().map((one) => ({ id: `new-${nextId++}`, ...one }));
      rows.push(...hit);
      for (const payload of [this.payload].flat())
        db.writes.push({ table: this.table, operation: 'insert', payload, matched: 1 });
    } else if (this.operation === 'update') {
      hit.forEach((one) => Object.assign(one, this.payload));
      db.writes.push({
        table: this.table,
        operation: 'update',
        payload: this.payload as Row,
        matched: hit.length,
      });
    } else if (this.operation === 'delete') {
      db.tables[this.table] = rows.filter((one) => !hit.includes(one));
      db.writes.push({ table: this.table, operation: 'delete', payload: {}, matched: hit.length });
    }
    if (this.sort) {
      const { column, ascending } = this.sort;
      hit = [...hit].sort(
        (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)
      );
    }
    const data = structuredClone(hit.slice(this.skip, this.skip + this.max));
    if (this.operation !== 'select' && !this.returns)
      return { data: null, error: null, count: null };
    if (this.shape === 'many') return { data, error: null, count: hit.length };
    if (this.shape === 'one' && data.length !== 1)
      return { data: null, error: { message: 'No rows' }, count: null };
    return { data: data[0] ?? null, error: null, count: null };
  }

  then<A, B>(
    done?: ((value: { data: any; error: any; count: number | null }) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null
  ) {
    return Promise.resolve()
      .then(() => this.run())
      .then(done, failed);
  }
}

export const supabase = {
  from: (table: string) => new Query(table),
  rpc: async (name: string) => db.rpc?.(name) ?? { data: null, error: { message: 'no function' } },
  channel: () => {
    const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
    return channel;
  },
  removeChannel: () => {},
};
