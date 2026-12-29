# CareHarmony HIMS: Deep Modules Architecture

Each domain directory under `src/modules/` is a **deep module**: a substantial amount of clinical/system behaviour hidden behind a small, focused interface.

## Module Layout

Every module follows this layout:

```
src/modules/
  <domain>/
    index.ts        ← Primary public entry point (import this from outside)
    types.ts        ← Optional public type definitions
    client.ts       ← Optional secondary entry point (no barrel files!)
    lib/            ← Private implementation (hidden from external callers)
    adapters/       ← Private infrastructure adapters (Supabase, external APIs)
    tests/          ← Module tests & fixtures
```

## The Four Boundary Rules (Enforced by `dependency-cruiser` over `src` and `tests`)

1. **Entry-point boundary**: Code outside a module (application components, hooks, or other modules) may import **only** that module's root entry points (`src/modules/<name>/index.ts`), never anything inside its private subfolders (`lib/`, `adapters/`, etc.).
2. **Intra-module freedom**: A module's internal files (`lib/`, `adapters/`) import each other freely.
3. **Tests through entry points**: Tests under `<domain>/tests/` exercise the module through its public entry points, never by reaching into internal subfolders.
4. **No circular dependencies**, in modules or anywhere else in `src`.

## Avoid Barrel Files

Do not create giant barrel `index.ts` files that re-export an entire internal directory tree. Expose small, clean, intent-revealing entry points (`index.ts`, `types.ts`, `ports.ts`) and keep implementation details private.

## Active Deep Modules

1. **`src/modules/order-safety/`**: Clinical order safety engine, DDI detection, allergy cross-matching, pediatric weight-based dosing bounds, and fail-closed CDS invariants.
2. **`src/modules/discharge-pipeline/`**: Discharges for the screen (ADR-0014: the doctor signs, pharmacy and billing clear in either order, the nurse releases): the open and finished discharges, whose turn it is, and the steps. The rules themselves run on the server, in `supabase/functions/discharge-workflow/`.
3. **`src/modules/prescription-dispensing/`**: Dispensing (ADR-0004): only a pharmacist, only what was checked, a part at a time if need be. The state is `prescriptions.status`; what was given is an append-only record in its notes. It matches prescribed medicines to stock, takes them from stock and says which line failed.
4. **`src/modules/critical-lab-escalation/`**: Critical laboratory values: which test has which normal and critical range, and the client of the server function `critical-lab-check`. The ladder of ADR-0005 (ordering doctor at 0 minutes, on-call at 5, Emergency Department at 10) runs on the server, in `supabase/functions/critical-lab-check/`. Only a recorded read-back stops it.
5. **`src/modules/vital-signs/`**: Clinical vital signs normalization, plausibility bounds, Royal College of Physicians NEWS2 physiological deterioration scoring, and panic alert detection.
6. **`src/modules/rbac/`**: Who may do what (ADR-0002, ADR-0005): the one place that decides whether a role sees a route, a menu item or an action.
7. **`src/modules/offline-store/`**: Encrypted offline caches and pending-write queue (SECF-06). IndexedDB database `caresync-offline`, AES-GCM records under a per-session non-extractable WebCrypto key, legacy localStorage migration, and `wipeOfflineStore()` for the logout purge.

## Running Boundary Validation

```bash
npm run lint:boundaries
```
