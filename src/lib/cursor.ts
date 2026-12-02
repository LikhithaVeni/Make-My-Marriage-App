// Keyset paging for lists sorted in memory (decision 71): each row has a sort
// key, and the cursor is the last row's key, base64url-encoded JSON.

export type SortKey = (string | number)[];

/** Orders two keys part by part. */
export function compareKeys(a: SortKey, b: SortKey): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}

export function encodeCursor(key: SortKey): string {
  return Buffer.from(JSON.stringify(key)).toString("base64url");
}

/** The key in a cursor, or null when it isn't one of ours. */
export function decodeCursor(cursor: string): SortKey | null {
  try {
    const key: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    );
    if (
      Array.isArray(key) &&
      key.every((part) => typeof part === "string" || typeof part === "number")
    ) {
      return key;
    }
  } catch {
    // Not base64url JSON.
  }
  return null;
}

/** One page of rows after `cursor`, and the cursor for the next page. */
export function pageOf<T>(
  rows: { row: T; key: SortKey }[],
  cursor: SortKey | null,
  limit: number,
): { rows: T[]; nextCursor: string | null } {
  const sorted = [...rows].sort((a, b) => compareKeys(a.key, b.key));
  const rest = cursor
    ? sorted.filter(({ key }) => compareKeys(key, cursor) > 0)
    : sorted;
  const page = rest.slice(0, limit);
  const last = page.at(-1);
  return {
    rows: page.map(({ row }) => row),
    nextCursor: rest.length > limit && last ? encodeCursor(last.key) : null,
  };
}
