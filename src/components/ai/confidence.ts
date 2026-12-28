/** Model confidence as words and a number, so it never rests on colour alone. Takes 0 to 1. */
export function describeConfidence(fraction: number): string {
  const word = fraction >= 0.8 ? 'High' : fraction >= 0.6 ? 'Moderate' : 'Low';
  return `${word} confidence, ${Math.round(fraction * 100)}%`;
}
