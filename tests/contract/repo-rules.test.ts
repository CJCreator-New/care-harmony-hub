/**
 * The rules of AGENTS.md that a machine can check. Each has two tests: this repository keeps the
 * rule, and the check still catches a mistake that was really made here (the commit is named).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  adrProblems,
  agentDocProblems,
  backendProblems,
  moduleListProblems,
  roleProblems,
  ticketProblems,
  wordProblems,
} from '../support/repoRules';

const root = path.resolve(import.meta.dirname, '../..');
const made: string[] = [];
afterEach(() => made.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true })));

/** A small repository with these files in it. */
function repository(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-'));
  made.push(dir);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  return dir;
}

describe('this repository keeps its rules', () => {
  it.each([
    ['decisions', adrProblems],
    ['documents for agents', agentDocProblems],
    ['the list of modules', moduleListProblems],
    ['tickets', ticketProblems],
    ['one back end', backendProblems],
    ['seven roles', roleProblems],
    ['the words of the glossary', wordProblems],
  ])('%s', (_, problems) => expect(problems(root)).toEqual([]));
});

describe('each check catches a mistake that was made here', () => {
  it('3d922d5 cited a decision that nobody had written', () => {
    const dir = repository({
      'docs/adr/0005-one-permission-model.md': '',
      'docs/agents/domain.md': '> _Contradicts ADR-0007 (event-sourced orders)_',
    });
    expect(adrProblems(dir)).toEqual([expect.stringContaining('ADR-0007 does not exist')]);
  });

  it('two decisions cannot share a number', () => {
    const dir = repository({ 'docs/adr/0005-one.md': '', 'docs/adr/0005-two.md': '' });
    expect(adrProblems(dir)).toEqual([
      expect.stringContaining('two decisions have the number 0005'),
    ]);
  });

  it('a2fc7ca~1 sent people to a module that did not exist, and left rbac off the list', () => {
    const dir = repository({
      'CONTEXT.md': '# Words',
      'src/modules/README.md': 'Copy `src/modules/example/`.',
      'src/modules/rbac/index.ts': '',
    });
    expect(agentDocProblems(dir)).toEqual([expect.stringContaining('src/modules/example/')]);
    expect(moduleListProblems(dir)).toEqual([expect.stringContaining('src/modules/rbac')]);
  });

  it('a2fc7ca~1 had tickets with a status of their own', () => {
    const dir = repository({
      '.scratch/audit/issues/07-clinical.md': 'Status: partly fixed (server parts remain)\n',
      '.scratch/audit/issues/12-edge.md': '**Status:** in-progress (shared layer done)\n',
      '.scratch/audit/issues/13-labels.md': 'Status: ready-for-human\n',
    });
    expect(ticketProblems(dir)).toEqual([
      expect.stringContaining('07-clinical.md: Status is "partly fixed'),
      expect.stringContaining('12-edge.md: Status is "in-progress'),
    ]);
  });

  it('3d922d5 had five servers beside Supabase', () => {
    const dir = repository({
      'services/patient-service/package.json': '{}',
      'package.json': '{"dependencies":{"fastify":"4"}}',
    });
    expect(backendProblems(dir)).toHaveLength(2);
  });

  it("3d922d5 gave a step of the discharge to 'billing', which nobody can be", () => {
    const dir = repository({
      'src/integrations/supabase/types.ts': "app_role: ['admin', 'receptionist'],",
      'src/Card.tsx': `const steps = [{ step: 5, role: 'billing' }, { step: 6, role: 'receptionist' }];
        const a = <div role="alert" />; const b = { role: 'Doctor' };`,
    });
    expect(roleProblems(dir)).toEqual([expect.stringContaining('src/Card.tsx:1: "billing"')]);
  });

  it('eec5244 showed people the old name, and words that the glossary avoids', () => {
    const dir = repository({
      'CONTEXT.md': '**Doctor**:\nPrescribes.\n_Avoid_: Provider, physician, clinician\n',
      'src/a.ts':
        "import x from './clinician';\nconst a = 'Another clinician just claimed this patient.';\nconst key = 'clinician_name';",
      'src/b.tsx': 'const b = <p>Physician verbal override</p>;\nconst c = <h1>AROCORD-HIMS</h1>;',
    });
    expect(wordProblems(dir)).toEqual([
      expect.stringContaining('src/a.ts:2: "clinician". The word is Doctor'),
      expect.stringContaining('src/b.tsx:1: "physician"'),
      expect.stringContaining('src/b.tsx:2: "AROCORD"'),
    ]);
  });
});
