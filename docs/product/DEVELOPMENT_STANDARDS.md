# Development standards

The rules for code in this repository. Where things are and how to add a page is in [FRONTEND_DEVELOPMENT.md](FRONTEND_DEVELOPMENT.md). Forms have [their own guide](FORMS_DEVELOPMENT_GUIDE.md). How a screen looks and speaks is in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Before anything else

- Use the words of [CONTEXT.md](../../CONTEXT.md) in names, texts and commits.
- Read the ADR that covers your area ([list](../adr)). If your change goes against one, write a new ADR.
- Change what is there before you add something new. Delete what nothing uses.
- A rule about patient safety goes in a module under `src/modules/`, not in a component. Read [the module rules](../../src/modules/README.md) first.

## Names

| Thing                | Written as                           | Example                       |
| -------------------- | ------------------------------------ | ----------------------------- |
| Component and file   | PascalCase                           | `PaymentDialog.tsx`           |
| Hook                 | camelCase, starts with `use`         | `useSuppliers.ts`             |
| Rules without screen | camelCase file next to the component | `finishVisit.ts`              |
| Constant             | UPPER_SNAKE_CASE                     | `OPEN_STATUSES`               |
| Folder               | kebab-case                           | `order-safety`                |
| Table and column     | snake_case, as in the database       | `patient_queue.check_in_time` |

Prettier decides the layout of the code. A hook formats every file you commit.

## TypeScript

- Strict mode is on. Do not switch a check off for one file.
- Take table types from the generated file: `Tables<'suppliers'>` and `TablesInsert<'suppliers'>` from `@/integrations/supabase/types`. Do not write them again by hand, and do not edit that file.
- Avoid `any`. Existing code still has some; do not add more.

## Reading data

A query lives in a hook, not in a component. This is `useSuppliers`:

```ts
export function useSuppliers() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['suppliers', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('suppliers')
        .select('*')
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
  });
}
```

- The query key starts with the name of the data, then the hospital id.
- Always throw the error. An empty list must mean "there is nothing", never "it could not be read".
- The database returns at most 1000 rows. Read a longer list page by page (see `useMedications`), or say on the screen that the list is cut.
- Clean what a person typed before it goes into a filter: `toIlikePattern` and `sanitizePostgrestFilterValue` in `src/utils/sanitize.ts`.
- The defaults are in `src/lib/queryClient.ts`: data counts as fresh for 5 minutes, one retry, no new read when the window gets focus. Set `staleTime: 0` for data that colleagues change, such as stock.

## Writing data

- Use `useMutation`, and invalidate the queries that show the changed data.
- **Prove that it was saved.** An update that row level security refuses changes nothing and returns no error. Ask for the row back with `.select('id')` and treat an empty answer as "not saved".
- **Check that nobody else changed it first.** Put the state you expect into the filter, for example `.eq('status', 'pending')`.
- Several writes that must happen together belong in one SQL function or one edge function.
- When a write fails, keep what was typed, say that it was not saved, and say what to do next.

## Telling the next person

A notice to a colleague goes through `triggerWorkflow` in `src/hooks/useWorkflowOrchestrator.ts`. The table `HANDOFFS` there decides who gets it. Add a row to the table instead of writing to `notifications` yourself. If nobody was told, say so on the screen.

## Who may do it

- In a component: `usePermissions().can('billing:write')`. For a page: a row in `src/modules/rbac/lib/routePolicy.ts`. See [RBAC_PERMISSIONS.md](../RBAC_PERMISSIONS.md).
- Hiding a button is for clarity. The database and the edge functions decide.
- Never compare role names in a component when a permission exists for it.

## Logs and the record of use

- Log through `src/utils/logger.ts`. It removes names, record numbers, phone numbers and clinical text. Pass an error through `sanitizeForLog` if you log it any other way.
- Record who opened or changed clinical data with `logActivity` from `useActivityLog`. Entries wait and are sent again when the connection fails.

## Database changes

1. Write SQL that can run twice without harm, in `supabase/pending-migrations/`. Nothing there is applied by itself.
2. Add it to the [README of that folder](../../supabase/pending-migrations/README.md) with the operator steps.
3. The app must work, or say clearly what is missing, until an operator has applied it.
4. After it is applied, generate `src/integrations/supabase/types.ts` again and run `npm run docs:data-model`.

The Supabase client is typed loosely (`src/integrations/supabase/query-helper.ts`), so the compiler does not catch a wrong column. `tests/contract` does: it compares every table, column and function that the app asks for with the generated types, before each commit.

## Edge functions

- Get the caller from `getAuthorizedActor` in `supabase/functions/_shared/authorize.ts`. Never take the hospital or the role from the request body.
- Check the body with a Zod schema (`_shared/validation.ts`).
- Answer through `_shared/response.ts`, so the CORS headers are right. Do not send back a raw error.
- Put rules in a file without imports from Deno, such as `discharge-workflow/rules.ts`, so that Vitest can test them.

## Testing standards

Test what a person would notice if it broke. A bug fix starts with a test that fails. [TESTING_STRATEGY.md](TESTING_STRATEGY.md) says which kind of test goes where.

## Before you commit

The commit hook runs Prettier on the changed files, the type check, the module boundaries and the contract tests. Run these yourself before you open a pull request:

```bash
npm run lint
npm run test:unit:all
npm run build
```

Commit messages look like `fix(billing): refuse a payment above the balance`. The checks on a pull request are in [CI_REQUIRED_CHECKS.md](../operations/CI_REQUIRED_CHECKS.md). For anything that touches patient data, go through [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md).
