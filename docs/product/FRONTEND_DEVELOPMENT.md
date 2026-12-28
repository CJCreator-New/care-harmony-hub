# Frontend development

Where things are in `src/`, how a page is built, and how to add one. The rules for the code itself are in [DEVELOPMENT_STANDARDS.md](DEVELOPMENT_STANDARDS.md). Components, states, wording and accessibility are in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); this page does not repeat them.

## Folders

| Folder                         | What is in it                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `src/pages/`                   | One file for each page, in a folder for each area. Loaded when the page is opened                        |
| `src/components/<area>/`       | The parts of the pages: `billing`, `consultations`, `lab`, `nurse`, `pharmacy` and so on                 |
| `src/components/dashboard/`    | The dashboards of the seven roles. `src/pages/Dashboard.tsx` picks one                                   |
| `src/components/ui/`           | Building blocks without knowledge of the hospital: buttons, dialogs, tables                              |
| `src/components/common/`       | Shared parts that know the app: `DataStatus`, `FormField`, `PriorityBadge`                               |
| `src/components/layout/`       | The frame around every page: menu, header, tab bar on a phone, dock for critical results                 |
| `src/components/search/`       | The search at the top                                                                                    |
| `src/modules/`                 | Safety rules and access rules, each behind one `index.ts`. See [its README](../../src/modules/README.md) |
| `src/hooks/`, `src/lib/hooks/` | Reading and writing data. `lib/hooks` holds appointments, sign-in, patients and pharmacy                 |
| `src/lib/`                     | Helpers: numbers and money (`format`), sign-in (`auth`), clean-up at sign-out (`security`)               |
| `src/contexts/`                | `AuthContext` and `ThemeContext`                                                                         |
| `src/config/routeManifest.ts`  | The menu                                                                                                 |
| `src/routes/`                  | All routes, with old addresses that lead to the new page                                                 |
| `src/integrations/supabase/`   | The client and the generated types. Do not edit the types by hand                                        |
| `src/styles/`                  | Fonts and design tokens. `npm run tokens:build` writes the tokens                                        |
| `src/test/`                    | Tests of components, hooks and pages. More tests are in `tests/`                                         |

Rules that need no screen sit in a plain `.ts` file next to the component that uses them, for example `src/components/consultations/finishVisit.ts`. They are easy to test there.

## Where state lives

| What                                 | Where                                                     |
| ------------------------------------ | --------------------------------------------------------- |
| Data from the database               | TanStack Query, in a hook. Do not copy it into `useState` |
| Who is signed in, hospital, roles    | `useAuth()` from `@/contexts/AuthContext`                 |
| What the person may do               | `usePermissions()` from `@/hooks/usePermissions`          |
| What is typed in a form              | react-hook-form, or `useState` for one or two fields      |
| Search text, open dialog, chosen tab | `useState` in the page                                    |

There is no other global store.

## A page

A page starts with the layout and one `PageHeader`, then shows its data in one of four states: loading, failed, empty, loaded.

```tsx
export default function SuppliersPage() {
  const suppliers = useSuppliers();

  return (
    <DashboardLayout>
      <PageHeader title="Suppliers" />
      <DataStatus
        isLoading={suppliers.isLoading}
        isError={suppliers.isError}
        resource="suppliers"
        onRetry={() => suppliers.refetch()}
      >
        {suppliers.data?.length ? (
          <SupplierTable rows={suppliers.data} />
        ) : (
          <EmptyState icon={Building2} title="No suppliers yet" action={<AddSupplier />} />
        )}
      </DataStatus>
    </DashboardLayout>
  );
}
```

This only shows the shape. The real page is `src/pages/suppliers/SuppliersPage.tsx`.

- "Could not load" and "there is nothing" are never the same screen. A nurse who sees an empty list must be able to trust it.
- A dialog that holds typed text does not close when someone taps beside it.
- The layout shows the bar for critical results, the offline notice and the line about paused live updates. A page does not repeat them.

## Adding a page

1. Write the page in `src/pages/<area>/` with a default export.
2. Add a `lazy` import and the route to `protectedRoutes` in `src/routes/routeDefinitions.tsx`, wrapped in `withRoleAccess`.
3. Add the path and its roles to `ROUTE_POLICIES` in `src/modules/rbac/lib/routePolicy.ts`. **A path without a policy is refused for everyone.**
4. Add it to the menu in `src/config/routeManifest.ts`. The menu takes the roles from the policy.
5. Add its name to `ROUTE_TITLES` in `src/hooks/usePageTitle.ts`.
6. Add it to `tests/visual/support/screens.ts`, so that the interface checks open it in every state.
7. Describe it in [the guide of the role](../INDEX.md) that uses it.

When you remove a page, let its address lead to the page that does the work now (`redirectRoutes`).

## Dates, money and phone numbers

- Dates: `format` from date-fns. A day is `d MMM yyyy`, a time is `HH:mm`.
- Money: `formatCurrency` from `@/lib/format`. It writes rupees with lakh grouping.
- Other numbers: `formatNumber` from the same file.
- Phone numbers: `formatPhone` from `@/lib/format/phone`.

## Live updates

A hook subscribes to a table with `supabase.channel(...)`, filters on `hospital_id`, and invalidates its query when a row changes. It unsubscribes when the component goes away. `useMedicationsRealtime` in `src/lib/hooks/pharmacy/useMedications.ts` is a short example. Do not put the changed row into the cache by hand.

## Speed

- Pages, dashboards and charts are loaded when they are needed. Do not import a page or `recharts` directly from a shared component; charts go through `useRecharts` in `src/components/ui/lazy-chart.tsx`.
- Select the columns that the screen shows. Shared lists are in `src/lib/queryColumns.ts`.
- Wait before you search: `useDebouncedValue`.
- Use `useMemo` and `memo` only where you measured a slow screen.

## Trying it out

- `npm run dev` starts the app on `http://localhost:8080`. The service worker is off in development.
- `/design-system` shows every component in every state. It exists in development only.
- `npm run test:visual` opens every page in every state, light and dark, at several widths. What each suite checks is in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md#checking-a-change).
