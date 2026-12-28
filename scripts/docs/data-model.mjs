#!/usr/bin/env node
/**
 * Writes docs/product/DATA_MODEL.md from src/integrations/supabase/types.ts, which is generated
 * from the live database. `npm run docs:data-model` writes it; with --check it only compares.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.join(root, 'docs/product/DATA_MODEL.md');

const file = path.join(root, 'src/integrations/supabase/types.ts');
const source = ts.createSourceFile(
  file,
  fs.readFileSync(file, 'utf8'),
  ts.ScriptTarget.Latest,
  true
);

const member = (node, name) =>
  node.members.find((m) => m.name?.getText().replace(/['"]/g, '') === name)?.type;
const database = source.statements.find(
  (s) => ts.isTypeAliasDeclaration(s) && s.name.text === 'Database'
).type;
const schema = member(database, 'public');

const typeName = (node) =>
  node
    .getText()
    .replace(/\s*\|\s*null\b/, '')
    .replace(/Database\['public'\]\['Enums'\]\['(\w+)'\]/, '$1')
    .replace(/\s+/g, ' ');

const text = (node) => node.getText().replace(/['"]/g, '');
const elements = (node) => (node && ts.isTupleTypeNode(node) ? [...node.elements] : []);

function table({ name, type }) {
  const insert = member(type, 'Insert');
  const references = new Map();
  for (const link of elements(member(type, 'Relationships'))) {
    const [column] = elements(member(link, 'columns')).map(text);
    const to = `${text(member(link, 'referencedRelation'))}.${elements(member(link, 'referencedColumns')).map(text)[0]}`;
    if (!references.has(column)) references.set(column, to);
  }
  const rows = member(type, 'Row').members.map((column) => {
    const key = column.name.getText();
    const input = insert?.members.find((m) => m.name.getText() === key);
    const required = input && !input.questionToken ? 'yes' : '';
    return `| \`${key}\` | ${typeName(column.type).replace(/\|/g, '\\|')} | ${required} | ${references.get(key) ?? ''} |`;
  });
  return [
    `### ${name.getText()}`,
    '',
    '| Column | Type | Needed to insert | Foreign key |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

const tables = member(schema, 'Tables').members;
const functions = member(schema, 'Functions').members.map((m) => m.name.getText());
const enums = member(schema, 'Enums').members;

const lines = [
  '# Data model',
  '',
  'Written by `npm run docs:data-model` from `src/integrations/supabase/types.ts`. Do not edit it by hand.',
  '',
  `The live database has ${tables.length} tables and ${functions.length} functions. The types are its best record: the SQL in`,
  '`supabase/migrations` cannot rebuild it (`supabase/baseline/REPLAY_FINDINGS_2026-11-05.md`).',
  '',
  '## Rules',
  '',
  '- **One hospital, one tenant.** Row-level security limits each row to the hospital that owns it. Every query also',
  '  filters by `hospital_id` where the table has it.',
  '- **Staff** are rows in `profiles`, with their roles in `user_roles`. A patient who signs in is linked by `patients.user_id`.',
  '- **Code may only ask for what is listed here.** `tests/contract/live-schema.test.ts` fails when it asks for more.',
  '- **Changes** go in `supabase/pending-migrations/` as SQL that can run twice. An operator applies it, then the types are',
  '  generated again and this file with them.',
  '',
  '## Tables',
  '',
  'Each foreign key is a relationship to the table named in the last column.',
  '',
  ...tables.map(table),
  '## Fixed values',
  '',
  ...enums.map(
    (m) => `- \`${m.name.getText()}\`: ${m.type.types?.map(text).join(', ') ?? text(m.type)}`
  ),
  '',
  '## Functions',
  '',
  functions.map((name) => `\`${name}\``).join(', '),
  '',
];
const markdown = lines.join('\n');

// Compared without spaces and dashes, because Prettier lines the tables up.
const shape = (value) => value.replace(/[\s-]+/g, '');
if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (shape(current) !== shape(markdown)) {
    console.error('docs/product/DATA_MODEL.md is out of date. Run: npm run docs:data-model');
    process.exit(1);
  }
  console.log(`DATA_MODEL.md matches the types (${tables.length} tables).`);
} else {
  fs.writeFileSync(target, markdown);
  console.log(
    `Wrote ${path.relative(root, target)}: ${tables.length} tables, ${functions.length} functions.`
  );
}
