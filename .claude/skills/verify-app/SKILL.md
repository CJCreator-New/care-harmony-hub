---
name: verify-app
description: Prove that a change works in the running CareHarmony app, with no password and no server. Use after every change that a person can see or that touches a rule, before you say that it is done.
---

# Verify the app

## Doctor

```sh
node -v                          # 22 or newer
test -d node_modules || npm ci
curl -sI 127.0.0.1:4180 | head -1 # an answer here is an old build: stop it if it is yours
```

In a cloud session: `export E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium VISUAL_CHROMIUM_PATH=/opt/pw-browsers/chromium`.

## Drive

Play the journey of the person who will use it. Playwright builds the app, serves it and stops it. The hospital behind it is in memory (`tests/e2e/README.md`).

| You changed                  | Run                                                                        |
| ---------------------------- | -------------------------------------------------------------------------- |
| Queue, vitals, consultation  | `walk-in`, `ward`                                                          |
| Prescriptions, safety checks | `safety`, `pharmacy`                                                       |
| Laboratory, critical values  | `lab`                                                                      |
| Scans                        | `imaging`                                                                  |
| Bills, payments              | `billing`, `discharge`                                                     |
| Sign-in, roles, routes, menu | `smoke`, `access`                                                          |
| The patient's own pages      | `portal`                                                                   |
| How a page looks or moves    | `npm run test:visual -- states reflow overlays accessibility layout-shift` |

```sh
npm run test:e2e -- lab --project=desktop --trace off
```

Nothing covers your change? Add a journey: check the saved row, and what the next person sees. Then break the app on purpose and see it go red.

## Evidence

To see a screen, put `await page.screenshot({ path: 'test-results/<name>.png' })` in the journey, look at the picture, and take the line out again. A failed journey leaves a picture and the text of each open screen in `test-results/`.

## Before you push

```sh
npm run verify   # types, lint, boundaries, unit tests, all journeys: about 4 minutes
```

Report what you ran and what came out. If you skipped a part, say which.

## Clean up

`test-results/` and `playwright-report/` are ignored by git. Stop only a server that you started.
