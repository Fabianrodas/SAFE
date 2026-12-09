const PAGE_BATCH_SIZE = 3

/** Load a bounded number of pages together while preserving server page order. */
export async function loadPagesInBatches<T>(
  pages: readonly number[],
  loadPage: (page: number) => Promise<T>,
  shouldContinue: () => boolean,
): Promise<T[]> {
  const results: T[] = []
  for (let start = 0; start < pages.length; start += PAGE_BATCH_SIZE) {
    if (!shouldContinue()) return results
    const batch = await Promise.all(
      pages.slice(start, start + PAGE_BATCH_SIZE).map((page) => loadPage(page)),
    )
    results.push(...batch)
  }
  return results
}
