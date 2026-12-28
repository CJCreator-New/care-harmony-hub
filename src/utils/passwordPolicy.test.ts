import { describe, expect, it } from 'vitest';

import { passwordProblems } from './passwordPolicy';

describe('passwordProblems', () => {
  it('accepts a password that meets every rule', () => {
    expect(passwordProblems('Correct-horse-9')).toEqual([]);
  });

  it.each([
    ['Short-1a', 'at least 12 characters'],
    ['correct-horse-9', 'uppercase'],
    ['CORRECT-HORSE-9', 'lowercase'],
    ['Correct-horse-x', 'number'],
    ['Correcthorse99', 'special character'],
  ])('names what is missing in %s', (password, problem) => {
    const problems = passwordProblems(password);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(problem);
  });
});
