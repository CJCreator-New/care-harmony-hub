/**
 * Who may read and write which rows. The rules are not typed here a second time: they are read from
 * the migration that is live (20261105000004_role_aware_rls.sql). Only the tables that file leaves
 * alone are listed below, each with its source.
 *
 * The rules are a small part of SQL: AND, OR, =, IN, IS NULL/TRUE and a few functions. Anything else
 * throws, so a new kind of rule cannot be skipped by accident.
 */
import fs from 'node:fs';
import path from 'node:path';

export type Row = Record<string, unknown>;
export type Command = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

/** `null` is a visitor who is not signed in. `service` is an edge function with the service role. */
export type Caller = { userId: string | null } | 'service';

export interface Tables {
  rows(table: string): Row[];
}

interface Policy {
  table: string;
  command: Command;
  using: string | null;
  check: string | null;
}

const RULES_FILE = 'supabase/pending-migrations/20261105000004_role_aware_rls.sql';

const staff = (column: string, roles = '*') =>
  `(${column} IN (SELECT public.my_staff_hospital_ids(${
    roles === '*'
      ? 'NULL'
      : `ARRAY[${roles
          .split(',')
          .map((role) => `'${role.trim()}'`)
          .join(', ')}]`
  })))`;
const self = (column: string) => `(${column} IN (SELECT public.my_patient_ids()))`;
const EVERY_STAFF_ROLE = '*';

const read = (table: string, using: string): Policy => ({
  table,
  command: 'SELECT',
  using,
  check: null,
});
const insert = (table: string, check: string): Policy => ({
  table,
  command: 'INSERT',
  using: null,
  check,
});
const update = (table: string, rule: string): Policy => ({
  table,
  command: 'UPDATE',
  using: rule,
  check: rule,
});

/** Tables that RULES_FILE does not own. */
const OTHER_POLICIES: Policy[] = [
  // supabase/migrations/20260613100405, 20261105000003
  read('profiles', `user_id = (SELECT auth.uid()) OR ${staff('hospital_id', EVERY_STAFF_ROLE)}`),
  update('profiles', 'user_id = (SELECT auth.uid())'),
  read('user_roles', `user_id = (SELECT auth.uid()) OR ${staff('hospital_id', 'admin')}`),
  read('user_roles', staff('hospital_id', EVERY_STAFF_ROLE)),
  read('hospitals', `${staff('id')} OR id IN (SELECT public.my_patient_hospital_ids())`),
  update('hospitals', staff('id', 'admin')),
  read('staff_invitations', staff('hospital_id', 'admin')),
  // drizzle/migrations 0004, 0018
  read('feature_flags', `hospital_id IS NULL OR ${staff('hospital_id')}`),
  // 20261105000008_audit_trail_integrity.sql: everybody writes and reads their own lines
  read('activity_logs', `user_id = (SELECT auth.uid()) OR ${staff('hospital_id', 'admin')}`),
  insert(
    'activity_logs',
    `user_id = (SELECT auth.uid()) AND (hospital_id IS NULL OR hospital_id = my_profile_hospital_id())`
  ),
  // 20261105000001
  read('lab_critical_alerts', staff('hospital_id', 'admin,doctor,nurse,lab_technician')),
  update('lab_critical_alerts', staff('hospital_id', 'admin,doctor,nurse,lab_technician')),
  // 20261228_doctor.sql and 20261228_discharge.sql: the suite runs as if both were applied
  read('drug_interactions', staff('hospital_id')),
  read('discharge_workflows', staff('hospital_id', 'admin,doctor,nurse,pharmacist,receptionist')),
];

type Token = { kind: 'text' | 'word' | 'mark'; value: string };

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  const pattern =
    /\s+|--[^\n]*|'((?:[^']|'')*)'|([A-Za-z_][\w.]*)|(::[\w]+(?:\[\])?)|(\|\||[(),=[\]])/gy;
  while (pattern.lastIndex < sql.length) {
    const at = pattern.lastIndex;
    const match = pattern.exec(sql);
    if (!match) throw new Error(`Cannot read this rule at: ${sql.slice(at, at + 60)}`);
    if (match[1] !== undefined)
      tokens.push({ kind: 'text', value: match[1].replaceAll("''", "'") });
    else if (match[2]) tokens.push({ kind: 'word', value: match[2] });
    else if (match[4]) tokens.push({ kind: 'mark', value: match[4] });
  }
  return tokens;
}

/** Reads the list of policies from the migration: `('table', 'name', 'COMMAND', using, check)`. */
function readPolicies(): Policy[] {
  const sql = fs.readFileSync(path.resolve(import.meta.dirname, '../../..', RULES_FILE), 'utf8');
  const from = sql.indexOf('INSERT INTO rls_migration_audit.s004_policy_spec');
  const start = sql.indexOf('(VALUES', from) + '(VALUES'.length;
  const tokens = tokenize(sql.slice(start, sql.indexOf(') AS v(t, p, c, u, k)', start)));
  let at = 0;
  const expect = (value: string) => {
    if (tokens[at]?.value !== value)
      throw new Error(`${RULES_FILE}: expected ${value}, found ${tokens[at]?.value}`);
    at += 1;
  };
  // One value is text, NULL, or a macro, joined with ||.
  const value = (): string | null => {
    let text = '';
    for (;;) {
      const token = tokens[at++];
      if (token.kind === 'text') text += token.value;
      else if (token.value === 'NULL') return null;
      else {
        expect('(');
        const args = [value() ?? ''];
        while (tokens[at].value === ',') {
          at += 1;
          args.push(value() ?? '');
        }
        expect(')');
        if (token.value === 'pg_temp.s004_staff') text += staff(args[0], args[1]);
        else if (token.value === 'pg_temp.s004_self') text += self(args[0]);
        else throw new Error(`${RULES_FILE}: unknown macro ${token.value}`);
      }
      if (tokens[at]?.value !== '||') return text;
      at += 1;
    }
  };
  const policies: Policy[] = [];
  while (at < tokens.length) {
    if (tokens[at].value === ',') at += 1;
    expect('(');
    const fields = [value()];
    while (tokens[at].value === ',') {
      at += 1;
      fields.push(value());
    }
    expect(')');
    const [table, , command, using, check] = fields;
    policies.push({ table: table!, command: command as Command, using, check });
  }
  return policies;
}

const POLICIES = [...readPolicies(), ...OTHER_POLICIES];

/** Tables with at least one rule. Anything else is closed, as in a database with RLS on. */
export const TABLES_WITH_RULES = new Set(POLICIES.map((policy) => policy.table));

export class AccessRules {
  constructor(private readonly db: Tables) {}

  /** May this caller use the command on this row? `check` looks at the row as it would become. */
  allows(command: Command, table: string, row: Row, caller: Caller, side: 'using' | 'check') {
    if (caller === 'service') return true;
    if (!caller.userId) return false;
    return POLICIES.some((policy) => {
      if (policy.table !== table || policy.command !== command) return false;
      const rule = policy[side] ?? policy.using;
      return rule !== null && this.evaluate(rule, row, caller.userId!);
    });
  }

  private find(table: string, column: string, value: unknown) {
    return this.db.rows(table).find((row) => row[column] === value);
  }

  private isActive(userId: string) {
    const profile = this.find('profiles', 'user_id', userId);
    return !!profile && profile.is_active !== false;
  }

  staffHospitals(userId: string, roles: readonly string[] | null) {
    if (!this.isActive(userId)) return [];
    return this.db
      .rows('user_roles')
      .filter((row) => row.user_id === userId && row.role !== 'patient')
      .filter((row) => !roles || roles.includes(String(row.role)))
      .map((row) => row.hospital_id);
  }

  private patientRows(userId: string) {
    return this.isActive(userId)
      ? this.db.rows('patients').filter((row) => row.user_id === userId)
      : [];
  }

  private call(name: string, args: unknown[], userId: string): unknown {
    const parent = (table: string, column: string) => this.find(table, 'id', args[0])?.[column];
    switch (name.replace('public.', '')) {
      case 'auth.uid':
        return userId;
      case 'my_staff_hospital_ids':
        return this.staffHospitals(userId, args[0] as string[] | null);
      case 'my_patient_ids':
        return this.patientRows(userId).map((row) => row.id);
      case 'my_patient_hospital_ids':
        return this.patientRows(userId).map((row) => row.hospital_id);
      case 'is_active_principal':
        return this.isActive(userId);
      case 'current_profile_id':
        return this.find('profiles', 'user_id', userId)?.id;
      case 'my_profile_hospital_id': // a sub-select in the migration
        return this.find('profiles', 'user_id', userId)?.hospital_id;
      case 'user_is_staff_of':
        return this.staffHospitals(String(args[0]), null).includes(args[1]);
      case 'user_is_member_of':
        return (
          this.staffHospitals(String(args[0]), null).includes(args[1]) ||
          this.patientRows(String(args[0])).some((row) => row.hospital_id === args[1])
        );
      case 'patient_hospital_id':
        return parent('patients', 'hospital_id');
      case 'prescription_hospital_id':
        return parent('prescriptions', 'hospital_id');
      case 'prescription_patient_id':
        return parent('prescriptions', 'patient_id');
      case 'invoice_hospital_id':
        return parent('invoices', 'hospital_id');
      case 'invoice_patient_id':
        return parent('invoices', 'patient_id');
      case 'purchase_order_hospital_id':
        return parent('purchase_orders', 'hospital_id');
      case 'coalesce':
        return args.find((arg) => arg !== null && arg !== undefined) ?? null;
      default:
        throw new Error(`Access rule uses ${name}(), which the fake database does not know`);
    }
  }

  private evaluate(rule: string, row: Row, userId: string): boolean {
    const tokens = tokenize(rule);
    let at = 0;
    const is = (value: string) => tokens[at]?.kind !== 'text' && tokens[at]?.value === value;
    const take = (value: string) => is(value) && !!(at += 1);
    const need = (value: string) => {
      if (!take(value)) throw new Error(`Access rule: expected ${value} in ${rule}`);
    };

    const list = (end: string) => {
      const values: unknown[] = [];
      while (!is(end)) {
        values.push(or());
        take(',');
      }
      need(end);
      return values;
    };
    const primary = (): unknown => {
      const token = tokens[at++];
      if (token.kind === 'text') return token.value;
      if (token.value === '(') {
        take('SELECT');
        const value = or();
        need(')');
        return value;
      }
      if (token.value === 'NULL') return null;
      if (token.value === 'ARRAY') {
        need('[');
        return list(']');
      }
      if (take('(')) return this.call(token.value, list(')'), userId);
      return row[token.value] ?? null;
    };
    const compare = (): unknown => {
      const left = primary();
      if (take('=')) return left !== null && left === primary();
      if (take('IS')) {
        const negated = take('NOT');
        const result = take('NULL') ? left === null : (need('TRUE'), left === true);
        return negated !== result;
      }
      if (take('IN')) {
        need('(');
        if (take('SELECT')) {
          const values = primary() as unknown[];
          need(')');
          return left !== null && values.includes(left);
        }
        return list(')').includes(left);
      }
      return left;
    };
    // Both sides are always read, so that the reader stays at the right place.
    const and = (): unknown => {
      let result = compare();
      while (take('AND')) {
        const right = compare();
        result = !!result && !!right;
      }
      return result;
    };
    const or = (): unknown => {
      let result = and();
      while (take('OR')) {
        const right = and();
        result = !!result || !!right;
      }
      return result;
    };

    const result = or();
    if (at !== tokens.length) throw new Error(`Access rule not read to the end: ${rule}`);
    return result === true;
  }
}
