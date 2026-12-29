---
name: two-builds
description: Two agents build the same thing without seeing each other, and two fresh agents try to break both. Only a bug that can be reproduced blocks. Use when the owner asks for it, or for a change with more than one good design.
---

# Two builds

You run it. You do not build, and you do not tell anyone whose work is whose.

## 1. Brief

Write one brief: the goal, the person it is for, what is out of scope, and how "done" is seen in the app. Separately, write 3 to 6 criteria for the choice. The builders do not get those.

## 2. Build

Start two agents at once, each with `isolation: "worktree"` and the same brief, word for word. Neither hears that there is another. Each commits its work and says what it ran. Both must pass `npm run verify` before review.

## 3. Hide the names

Toss a coin for which one is **A** and which is **B**, and write it down for yourself only. Give the reviewers two plain folders, made with `git archive`: no history, no branch names, no report of the builder.

## 4. Review, two rounds at most

Start two new agents at once. Each gets the brief and both folders, and does not hear about the other reviewer. They may not change the code. They try to break it, and each finding has:

- A or B, and one line that says what goes wrong for whom
- the exact command or steps
- what came out, and what the brief asks for

What they did not run, they leave out. Style, names and "could be" do not count. No findings is a good answer.

Run every finding again yourself. **It blocks only if you see it too.** Send the ones that hold to the builder of that version, with a test that fails, and nothing about the other version. Then the same reviewers get one more round, on the fixes. After that it is over.

## 5. Choose

- Only one version has no open bug: keep it.
- Both: judge by your criteria. If they are equal, keep the smaller one. Take an idea from the other only if it stands alone, and verify again.
- Neither: keep none. Say so.

Run `npm run verify` on the version that stays. Remove only the worktrees that you made.

## 6. Report

Which one stays and why, in two lines. Then a table: version, bug, how to reproduce it, who caught it, fixed or not. Then the number of findings that you could not reproduce.
