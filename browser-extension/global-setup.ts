/**
 * Polyfills `Map.groupBy` on runtimes that predate ES2024 (Node 20).
 *
 * Vitest 5's reporter groups errors with `Map.groupBy`; without the polyfill
 * the reporter crashes instead of printing the summary, which hides real
 * test failures. The built-in is used when present, so newer runtimes and
 * Node 22 are unaffected.
 */
export default function setupMapGroupBy(): void {
  const mapWithGroupBy = Map as typeof Map & {
    groupBy?: <K, V>(
      items: Iterable<V>,
      callback: (value: V, index: number) => K,
      thisArg?: unknown,
    ) => Map<K, V[]>;
  };

  if (mapWithGroupBy.groupBy !== undefined) return;

  mapWithGroupBy.groupBy = <K, V>(
    items: Iterable<V>,
    callback: (value: V, index: number) => K,
    thisArg?: unknown,
  ): Map<K, V[]> => {
    const groups = new Map<K, V[]>();
    let index = 0;

    for (const item of items) {
      const key = callback.call(thisArg, item, index);
      const group = groups.get(key);

      if (group) {
        group.push(item);
      } else {
        groups.set(key, [item]);
      }

      index += 1;
    }

    return groups;
  };
}
