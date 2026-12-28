import { TriangleAlert } from 'lucide-react';

/** What signing out would delete. Nothing is shown when everything has been sent. */
export function UnsentWorkNotice({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex gap-3 rounded-xl border border-warning-border bg-warning-subtle p-4 text-left text-sm">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">Not sent yet, only on this device: {items.length}</p>
        <p>Signing out deletes this. Write it down, or stay signed in until it is sent.</p>
        <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-5">
          {items.map((item, index) => (
            <li key={`${index}-${item}`} className="break-words">
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
