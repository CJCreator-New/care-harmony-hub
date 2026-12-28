/** Why nothing was saved. Shown above the buttons of a dialog that keeps what was typed. */
export function SaveProblem({ problem }: { problem: string | undefined }) {
  if (!problem) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive-border bg-destructive-subtle px-3 py-2 text-sm"
    >
      Not saved: {problem}. Check it and try again.
    </p>
  );
}
