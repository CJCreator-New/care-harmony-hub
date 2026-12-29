---
name: correct
description: Turn a mistake that happened twice into a check that catches it. Use when the owner corrects you, a review finds something seen before, or somebody asks to enforce a rule.
---

# Correct

1. **Name the class, with evidence.** Two real cases, each with a commit or a file and line. One case: fix it and stop here.
2. **Pick the highest level that can hold it.** Make it impossible (design) → a type → lint or boundaries → a test in `tests/contract` → a line in AGENTS.md. If you go down a level, say why the one above did not work.
3. **Fix what breaks the rule today.** If that is too much for now, put the exception on the line itself with a reason and an end date, and ask the owner.
4. **Prove it on the real mistake.** Unpack the old commit (`git archive <sha> | tar x -C <folder>`), run the check there, and see it fail for that line. Then run it here and see it pass. For `repo-rules`, keep the mistake as a test case. A check that has only ever passed proves nothing.
5. **Look for noise.** Read every hit on today's code. A check with false alarms gets switched off: narrow it.
6. **Write the error for the next person**: what to do instead, and which decision says so.
7. **Update the table in AGENTS.md**, and delete the prose that the check replaces. Never delete a rule about safety, privacy or operation because it looks unused.

It must run in the commit hook and in CI with the same command. One commit for each class.

Report: the class, its evidence, the level, and the failing and passing output.
