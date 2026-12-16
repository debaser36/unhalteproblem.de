/**
 * Duplicate detection for the checks of the course schemas. Internal to the
 * contract: the exported schemas use it, clients don't need it.
 */

/**
 * The indexes of the items whose key occurred before; items without a key
 * (`undefined`) are not compared. `seen` holds the keys of earlier items:
 * pass the same set for several arrays to check them together.
 */
export const duplicateIndexes = <T>(
  items: ReadonlyArray<T>,
  key: (item: T) => string | undefined,
  seen: Set<string> = new Set(),
): ReadonlyArray<number> => {
  const duplicates: Array<number> = [];
  items.forEach((item, index) => {
    const k = key(item);
    if (k === undefined) return;
    if (seen.has(k)) duplicates.push(index);
    else seen.add(k);
  });
  return duplicates;
};

/**
 * The key of an id (a UUID) for `duplicateIndexes`: UUIDs are case
 * insensitive, so `ABC…` and `abc…` are the same id.
 */
export const uuidKey = (id: string): string => id.toLowerCase();
