# Working on CareHarmony HIMS

One person runs this repository. Work so that they never have to check what you could have checked.

## How to work

1. **Say the goal and the smallest change that reaches it.** Then name the shape of the data. Write code after that.
2. **Remove before you add.** A change that deletes code is worth more than one that adds an option.
3. **Try it, do not ask.** Ask only for what you cannot undo, or cannot find out: production data, a deployment, a message to a patient or staff, a secret, money, a merge.
4. **Prove it in the running app.** Use the `verify-app` skill. Say what you measured, what you concluded from it, and what you guess.
5. **Fix the cause.** Find the first wrong value, not the place where it hurt.
6. **Corrected twice? Make it a check.** Use the `correct` skill, and add the row below. No second document that says the same.

For a change with more than one good design, use `two-builds`. It costs four agents, so not for a small fix.

## Rules, and what enforces them

A rule in this table needs no reminder: breaking it fails the commit hook and CI, and the error says what to do.

| Rule                                                                                                                                                         | Enforced by                    | A mistake here that it catches                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------- |
| Use a module only through its entry point, tests too ([layout](src/modules/README.md))                                                                       | `lint:boundaries`              | 6 imports past the door in `eec5244`. The old gate read 177 of 808 files.       |
| No import cycles, anywhere                                                                                                                                   | `lint:boundaries`              | 3 cycles through sign-in in `eec5244`                                           |
| Clinical screens never import bills (ADR-0002)                                                                                                               | `lint:boundaries`              | The consultation page made invoices (`3d922d5`)                                 |
| An entry point names what it exports, no `export *` from a private folder                                                                                    | ESLint                         | `critical-lab-escalation` exported a whole file                                 |
| Seven roles (ADR-0002)                                                                                                                                       | Type `UserRole`, `repo-rules`  | `role: 'billing'`, `'staff'` in `3d922d5`: steps for nobody                     |
| The words of [CONTEXT.md](CONTEXT.md) on the screen, and one product name (ADR-0011)                                                                         | `repo-rules`                   | "AROCORD-HIMS" in `3d922d5`, "Another clinician…" in `eec5244`                  |
| Supabase is the only back end (ADR-0007)                                                                                                                     | `repo-rules`                   | Five servers in `services/` (`3d922d5`)                                         |
| A cited decision exists, and its number is its own ([docs/adr](docs/adr))                                                                                    | `repo-rules`                   | ADR-0007 cited and never written (`3d922d5`)                                    |
| One context. Paths in these documents exist, and every module is on the list                                                                                 | `repo-rules`                   | The README named a module that did not exist, and left out `rbac` (`a2fc7ca~1`) |
| Tickets are `.scratch/<feature>/issues/NN-title.md` with a known `Status:` ([tracker](docs/agents/issue-tracker.md), [labels](docs/agents/triage-labels.md)) | `repo-rules`, in the hook only | "partly fixed (…)" as a status (`a2fc7ca~1`)                                    |

`repo-rules` is `tests/contract/repo-rules.test.ts`. It holds those mistakes, so a check that stops working fails too.

## Rules that need judgment

- **If a safety check cannot run, the action does not go through** (ADR-0005). Every new check needs a test in which it breaks down, like those in `tests/e2e/safety.spec.ts`.
- Read [CONTEXT.md](CONTEXT.md) and the decisions about your area first. If you go against one, say so and give the reason.
- This repository is public. No secret, no patient, and no description of a weakness that is still open.
- Pull requests, merges and deployments: only when the owner asks for that one.
