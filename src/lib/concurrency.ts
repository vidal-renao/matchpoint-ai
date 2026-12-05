// ============================================================================
// MatchPoint AI — Bounded-concurrency map
// src/lib/concurrency.ts
// ============================================================================

/**
 * Runs `fn` over `items` with at most `limit` calls in flight.
 * Results keep the input order. Rejections are not swallowed: callers decide.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };

  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker);
  await Promise.all(workers);
  return results;
}
