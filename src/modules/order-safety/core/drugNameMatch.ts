/**
 * Compares a medicine as ordered ("Allopurinol 100 mg tablet") with a name from an
 * interaction list ("Allopurinol"). Whole words only: "Iron" is not in "Spironolactone".
 */
const words = (name: string) =>
  ` ${name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

export function sameMedicine(a: string, b: string): boolean {
  const [first, second] = [words(a), words(b)];
  if (first.trim().length < 3 || second.trim().length < 3) return false;
  return first.includes(second) || second.includes(first);
}
