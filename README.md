# CareHarmony HIMS

A web app for hospitals and clinics in India. It follows a patient from the front desk to the doctor, the laboratory, the pharmacy, the bill and the discharge, and gives patients a portal for their own visits, medicines and results. One installation serves many hospitals; each one sees only its own data.

- **What it does, and what it does not:** [Product guide](docs/PRODUCT_GUIDE.md)
- **How to use it, by role:** [Doctor](docs/workflows/doctor.md), [Nurse](docs/workflows/nurse.md), [Receptionist](docs/workflows/receptionist.md), [Pharmacist](docs/workflows/pharmacist.md), [Lab Technician](docs/workflows/lab_technician.md), [Admin](docs/workflows/admin.md), [Patient](docs/workflows/patient.md)
- **Everything else:** [Documentation index](docs/INDEX.md)

## Built with

React 18, TypeScript, Vite, Tailwind CSS and shadcn/ui in the browser. Supabase behind it: Postgres with row level security, sign-in, live updates, file storage and edge functions. There is no other server. See [System architecture](docs/product/SYSTEM_ARCHITECTURE.md).

## Run it on your computer

You need Git, Node.js 22 and a Supabase project that has the CareHarmony database.

```bash
git clone <the address of this repository>
cd care-harmony-hub
npm ci
cp .env.example .env
npm run dev
```

The app opens on `http://localhost:8080`.

Fill in two values in `.env` before you start:

| Variable                        | What it is                          |
| ------------------------------- | ----------------------------------- |
| `VITE_SUPABASE_URL`             | The address of the Supabase project |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The public key of that project      |

Everything that starts with `VITE_` ends up in the public app. **Never put a secret there.** Secrets belong in the edge functions of the project.

The SQL files in this repository cannot build the database from nothing yet. See [the baseline notes](supabase/baseline/README.md). Without a database you can still run the tests. To look at the components on `/design-system`, put any `https://` address in the first variable and any text in the second.

## Commands

| Command                   | What it does                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `npm run dev`             | Starts the app for development                                      |
| `npm run build`           | Builds the app into `dist/`                                         |
| `npm run lint`            | Checks the code style                                               |
| `npm run type-check`      | Checks the types                                                    |
| `npm run lint:boundaries` | Checks that nothing reaches into a module in `src/modules/`         |
| `npm run test:unit:all`   | Runs the Vitest tests                                               |
| `npm run test:e2e`        | Runs the browser tests against a stand-in for the database          |
| `npm run test:visual`     | Opens every page in every state and checks how it looks and behaves |
| `npm run docs:data-model` | Writes the data model again from the database types                 |

Which test goes where is in [Testing strategy](docs/product/TESTING_STRATEGY.md). A commit runs Prettier, the type check, the module boundaries and the contract tests.

## Where things are

```
src/               The app. Folders are explained in docs/product/FRONTEND_DEVELOPMENT.md
src/modules/       Safety and access rules, each behind one entry point
supabase/          Edge functions, and the SQL that an operator applies
tests/             Contract, security, browser and visual tests
docs/              Guides, decisions and procedures
CONTEXT.md         The words we use
```

## Before you change something

1. Read [Development standards](docs/product/DEVELOPMENT_STANDARDS.md) and the [decision](docs/adr) that covers your area.
2. For anything near patient data or access, go through the [Security checklist](docs/product/SECURITY_CHECKLIST.md).
3. If you find a weakness, tell the repository owner directly. Do not open a public issue.

## Licence

Proprietary software. All rights reserved.
