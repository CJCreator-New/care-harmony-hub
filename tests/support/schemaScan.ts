/** Finds every place in the code that asks the database for something it does not have. */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { liveSchema, schemaProblems } from './schema';

export interface Drift {
  /** Repo-relative file, with no line number, so that a list of known cases stays stable. */
  file: string;
  line: number;
  problem: string;
}

const WRITES = new Set(['insert', 'update', 'upsert']);
const FILTERS = new Set(
  'eq neq gt gte lt lte like ilike is in contains containedBy overlaps order not'.split(' ')
);
const EXPRESSION = '<expression>';

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return /node_modules|__tests__|\/test$/.test(full) ? [] : sourceFiles(full);
    const isCode = /\.tsx?$/.test(entry.name) && !/\.(test|spec|d)\.tsx?$/.test(entry.name);
    return isCode && !full.endsWith('integrations/supabase/types.ts') ? [full] : [];
  });
}

/** `const X = '...'` and `const X = { a: '...' }` from anywhere, so that shared column lists are read too. */
function stringConstants(sources: ts.SourceFile[]) {
  const constants = new Map<string, string>();
  for (const source of sources) {
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(name) || !initializer) continue;
        const value = unwrap(initializer);
        if (ts.isStringLiteralLike(value)) constants.set(name.text, value.text);
        if (!ts.isObjectLiteralExpression(value)) continue;
        for (const property of value.properties) {
          if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue;
          const text = unwrap(property.initializer);
          if (ts.isStringLiteralLike(text))
            constants.set(`${name.text}.${property.name.text}`, text.text);
        }
      }
    }
  }
  return constants;
}

function unwrap(node: ts.Node): ts.Node {
  return ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isSatisfiesExpression(node)
    ? unwrap(node.expression)
    : node;
}

/** Columns of a PostgREST select, leaving out embedded tables, `*` and casts. */
function selectedColumns(select: string): string[] {
  let depth = 0;
  let top = '';
  for (const char of select) {
    if (char === '(') depth += 1;
    if (depth === 0) top += char;
    if (char === ')') {
      depth -= 1;
      top += '()';
    }
  }
  return top
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part !== '*' && !part.includes('()') && !part.includes('!'))
    .map((part) => part.split('::')[0].split('->')[0])
    .map((part) => (part.includes(':') ? part.slice(part.indexOf(':') + 1) : part).trim())
    .filter((part) => /^[a-z_0-9]+$/.test(part));
}

export function scanForDrift(root: string, dirs: string[]): Drift[] {
  const files = dirs.flatMap((dir) => sourceFiles(path.join(root, dir)));
  const sources = files.map((file) =>
    ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    )
  );
  const constants = stringConstants(sources);
  const drift: Drift[] = [];

  const text = (node: ts.Node | undefined): string | undefined => {
    if (!node) return undefined;
    const value = unwrap(node);
    if (ts.isStringLiteralLike(value)) return value.text;
    if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = text(value.left);
      const right = text(value.right);
      return left !== undefined && right !== undefined ? left + right : undefined;
    }
    if (ts.isIdentifier(value) || ts.isPropertyAccessExpression(value))
      return constants.get(value.getText());
    return undefined;
  };

  /** The table that a chain such as `supabase.from('x').select().eq()` starts with. */
  const tableOf = (node: ts.Node): string | undefined => {
    let current = node;
    while (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
      if (current.expression.name.text === 'from') {
        return /storage$/.test(current.expression.expression.getText())
          ? undefined
          : text(current.arguments[0]);
      }
      current = unwrap(current.expression.expression);
    }
    return undefined;
  };

  for (const source of sources) {
    const file = path.relative(root, source.fileName);
    const report = (node: ts.Node, problem: string) =>
      drift.push({
        file,
        problem,
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        const [argument] = node.arguments;

        if (method === 'from') {
          const table = tableOf(node);
          if (table && /^[a-z_0-9]+$/.test(table) && !liveSchema.tables.has(table)) {
            report(node.expression.name, `${table}: no such table in the live schema`);
          }
        } else if (method === 'rpc') {
          const name = text(argument);
          if (name && !liveSchema.functions.has(name))
            report(node.expression.name, `${name}(): no such function`);
        } else {
          const table = tableOf(node.expression.expression);
          const shape = table ? liveSchema.tables.get(table) : undefined;
          if (table && shape) {
            const isMissing = (column: string) => !shape.columns.has(column);
            if (method === 'select') {
              for (const column of selectedColumns(text(argument) ?? '').filter(isMissing)) {
                report(node.expression.name, `${table}.${column}: no such column`);
              }
            } else if (FILTERS.has(method)) {
              const column = text(argument);
              if (column && /^[a-z_0-9]+$/.test(column) && isMissing(column)) {
                report(node.expression.name, `${table}.${column}: no such column`);
              }
            } else if (WRITES.has(method) && argument) {
              let row = unwrap(argument);
              if (ts.isArrayLiteralExpression(row) && row.elements[0])
                row = unwrap(row.elements[0]);
              if (ts.isObjectLiteralExpression(row)) {
                const payload: Record<string, unknown> = {};
                let complete = method === 'insert';
                for (const property of row.properties) {
                  if (
                    ts.isSpreadAssignment(property) ||
                    !property.name ||
                    ts.isComputedPropertyName(property.name)
                  ) {
                    complete = false;
                    continue;
                  }
                  const value = ts.isPropertyAssignment(property)
                    ? text(property.initializer)
                    : undefined;
                  payload[(property.name as ts.Identifier).text] = value ?? EXPRESSION;
                }
                for (const problem of schemaProblems(
                  table,
                  payload,
                  complete ? 'insert' : 'update'
                )) {
                  if (!problem.includes(EXPRESSION)) report(node.expression.name, problem);
                }
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return drift;
}
