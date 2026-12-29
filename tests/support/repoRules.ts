/**
 * The rules of AGENTS.md, and of the documents it names, that a machine can check. Each problem
 * says what to do instead. `tests/contract/repo-rules.test.ts` runs them in the hook and in CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SKIP = new Set(['node_modules', '.git', 'dist', 'coverage', 'test-results']);

function filesIn(root: string, dir: string, wanted: RegExp): string[] {
  const start = path.join(root, dir);
  if (!fs.existsSync(start)) return [];
  if (fs.statSync(start).isFile()) return wanted.test(dir) ? [dir] : [];
  return fs
    .readdirSync(start, { withFileTypes: true })
    .filter((entry) => !SKIP.has(entry.name))
    .flatMap((entry) => {
      const file = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) return filesIn(root, file, wanted);
      return wanted.test(file) ? [file] : [];
    });
}

const read = (root: string, file: string) =>
  fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file), 'utf8') : '';

/** docs/adr: one number per decision, and nothing cites a decision that nobody wrote down. */
export function adrProblems(root: string): string[] {
  const names = filesIn(root, 'docs/adr', /\.md$/).map((file) => path.basename(file));
  const numbers = names.map((name) => name.slice(0, 4));
  const problems = names
    .filter((name) => !/^\d{4}-[a-z0-9-]+\.md$/.test(name))
    .map((name) => `docs/adr/${name}: call it NNNN-short-title.md`);
  for (const number of new Set(numbers.filter((one, at) => numbers.indexOf(one) !== at)))
    problems.push(`docs/adr: two decisions have the number ${number}. Take the next free one.`);

  const citing = ['src', 'docs', 'supabase', 'tests', 'AGENTS.md', 'CONTEXT.md', 'README.md'];
  for (const file of citing.flatMap((dir) => filesIn(root, dir, /\.(md|tsx?|sql|mjs)$/))) {
    if (file.startsWith('tests/contract/repo-rules')) continue;
    for (const [, number] of new Set(read(root, file).match(/ADR-\d{4}/g) ?? [])
      .values()
      .map((cited) => cited.split('-')))
      if (!numbers.includes(number))
        problems.push(
          `${file}: ADR-${number} does not exist. Write it in docs/adr, or cite another.`
        );
  }
  return problems;
}

/** One CONTEXT.md, at the root, and every path that the agent documents name exists. */
export function agentDocProblems(root: string): string[] {
  const problems = [
    ...filesIn(root, 'CONTEXT-MAP.md', /./),
    ...filesIn(root, 'src', /(^|\/)(CONTEXT\.md|docs\/adr\/.*)$/),
  ].map((file) => `${file}: this repository has one context. Use CONTEXT.md and docs/adr.`);
  if (!read(root, 'CONTEXT.md')) problems.push('CONTEXT.md is missing.');

  const documents = [
    'AGENTS.md',
    'src/modules/README.md',
    ...filesIn(root, '.claude/skills', /\.md$/),
  ];
  for (const file of documents) {
    const text = read(root, file);
    const links = [...text.matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)].map(([, to]) =>
      path.posix.join(path.posix.dirname(file), to)
    );
    const paths = [...text.matchAll(/`((?:src|docs|tests|scripts|supabase)\/[^`\s<>*…{}]+)`/g)];
    for (const target of new Set([...links, ...paths.map(([, named]) => named)]))
      if (!fs.existsSync(path.join(root, target)))
        problems.push(`${file}: ${target} does not exist. Correct the path or remove it.`);
  }
  return problems;
}

/** The list in src/modules/README.md is how people find a module before they write another. */
export function moduleListProblems(root: string): string[] {
  const listed = read(root, 'src/modules/README.md');
  if (!listed) return [];
  return fs
    .readdirSync(path.join(root, 'src/modules'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap(({ name }) => [
      ...(listed.includes(`src/modules/${name}/`)
        ? []
        : [`src/modules/${name}: add it to the list in src/modules/README.md`]),
      ...(fs.existsSync(path.join(root, 'src/modules', name, 'index.ts'))
        ? []
        : [`src/modules/${name}: it needs an index.ts, its public entry point`]),
    ]);
}

/** docs/agents/issue-tracker.md and triage-labels.md. The last two are for wayfinder tickets. */
const STATUSES = [
  'needs-triage',
  'needs-info',
  'ready-for-agent',
  'ready-for-human',
  'wontfix',
  'claimed',
  'resolved',
];

export function ticketProblems(root: string): string[] {
  return filesIn(root, '.scratch', /\/issues\/.*\.md$/).flatMap((file) => {
    const name = path.basename(file);
    const text = read(root, file);
    const status = /^\W*Status:\W*(.*?)\W*$/m.exec(text)?.[1];
    // A wayfinder ticket has a type, and no status until somebody claims it.
    const isOpenWayfinder = status === undefined && /^\W*Type:/m.test(text);
    return [
      ...(/^(?!00)\d{2}-[a-z0-9-]+\.md$/.test(name)
        ? []
        : [`${file}: call it NN-short-title.md, from 01`]),
      ...(isOpenWayfinder || (status && STATUSES.includes(status))
        ? []
        : [
            `${file}: Status is "${status ?? 'missing'}". Use one of ${STATUSES.join(', ')}, and put the rest under ## Comments.`,
          ]),
    ];
  });
}

/** ADR-0001 and ADR-0007: Supabase is the whole back end. */
export function backendProblems(root: string): string[] {
  const { dependencies = {}, devDependencies = {} } = JSON.parse(
    read(root, 'package.json') || '{}'
  );
  const servers = /^(express|fastify|koa|hapi|@hapi\/hapi|@nestjs\/core|hono|kafkajs|amqplib)$/;
  return [
    ...['services', 'server', 'backend']
      .filter((dir) => fs.existsSync(path.join(root, dir)))
      .map((dir) => `${dir}/: there is no other server. Write an edge function (ADR-0007).`),
    ...Object.keys({ ...dependencies, ...devDependencies })
      .filter((name) => servers.test(name))
      .map((name) => `package.json: ${name} is for a server of our own (ADR-0007).`),
  ];
}

/** Old names of the product (ADR-0011), and the words the glossary tells us to avoid. */
const OLD_NAMES = ['CareSync', 'AROCORD'];
const ALLOWED: Record<string, string> = {
  issue: 'an ordinary word for a problem, as in "2 issues found"',
  Alert: 'the name of a level of consciousness (AVPU), and of high-alert medicines',
};

function avoidedWords(root: string): Map<string, string> {
  const words = new Map(OLD_NAMES.map((name) => [name, 'CareHarmony HIMS']));
  for (const [, term, avoid] of read(root, 'CONTEXT.md').matchAll(
    /^\*\*(.+?)\*\*:\n(?:.+\n)+?_Avoid_: (.+)$/gm
  ))
    for (const word of avoid.split(', ')) if (!(word in ALLOWED)) words.set(word, term);
  return words;
}

/** Text that somebody can read: words between tags, and strings with a space or a capital. */
export function wordProblems(root: string): string[] {
  const words = [...avoidedWords(root)].map(
    ([word, instead]) => [new RegExp(`\\b${word}s?\\b`, 'i'), word, instead] as const
  );
  const files = filesIn(root, 'src', /\.tsx?$/).filter(
    (file) => !/\.test\.|\/test\/|\/tests\/|__tests__|integrations\/supabase/.test(file)
  );
  return files.flatMap((file) => {
    const source = ts.createSourceFile(file, read(root, file), ts.ScriptTarget.Latest, true);
    const problems: string[] = [];
    const see = (node: ts.Node) => {
      const isInsideTemplate =
        ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
      if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || isInsideTemplate) {
        const text = node.text.trim();
        const isRead = ts.isJsxText(node) || /\s/.test(text) || /^[A-Z][a-zA-Z]*$/.test(text);
        for (const [pattern, word, instead] of words)
          if (isRead && !ts.isImportDeclaration(node.parent) && pattern.test(text)) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart());
            problems.push(`${file}:${line + 1}: "${word}". The word is ${instead} (CONTEXT.md).`);
          }
      }
      ts.forEachChild(node, see);
    };
    see(source);
    return problems;
  });
}

/** Values of a `role` field that are not about our people: HTML, and Supabase's signed-in user. */
const OTHER_ROLES = ['button', 'authenticated'];

/** ADR-0002: seven roles. `role: 'billing'` compiles where the field is a plain string. */
export function roleProblems(root: string): string[] {
  const roles = [
    ...(/app_role: \[([^\]]+)\]/
      .exec(read(root, 'src/integrations/supabase/types.ts'))?.[1]
      .matchAll(/['"](\w+)['"]/g) ?? []),
  ].map(([, role]) => role);
  const isRoleField = (node: ts.Node) =>
    /^(\w+_)?role$|^\w+Role$/.test(
      ts.isPropertyAccessExpression(node) ? node.name.text : ts.isIdentifier(node) ? node.text : ''
    );
  return filesIn(root, 'src', /\.tsx?$/)
    .filter((file) => !/\.test\.|\/test\/|\/tests\/|__tests__|integrations\/supabase/.test(file))
    .flatMap((file) => {
      const source = ts.createSourceFile(file, read(root, file), ts.ScriptTarget.Latest, true);
      const problems: string[] = [];
      const check = (field: ts.Node, value: ts.Node) => {
        if (!isRoleField(field) || !ts.isStringLiteralLike(value)) return;
        if (!/^[a-z_]+$/.test(value.text) || [...roles, ...OTHER_ROLES].includes(value.text))
          return;
        const { line } = source.getLineAndCharacterOfPosition(value.getStart());
        problems.push(
          `${file}:${line + 1}: "${value.text}" is not a role. Use one of UserRole in src/types/rbac.ts.`
        );
      };
      const see = (node: ts.Node) => {
        if (ts.isPropertyAssignment(node)) check(node.name, node.initializer);
        if (ts.isBinaryExpression(node) && /^[!=]==?$/.test(node.operatorToken.getText()))
          check(node.left, node.right);
        ts.forEachChild(node, see);
      };
      see(source);
      return problems;
    });
}
