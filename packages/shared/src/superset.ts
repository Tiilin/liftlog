/**
 * Supersets: consecutive exercises that share a `supersetGroup` number are done
 * back to back. Groups are stored per exercise row (routine or workout), so a
 * superset is always a contiguous run of positions with the same number.
 */

export type SupersetGroups = readonly (number | null | undefined)[];

/**
 * Clean up group numbers after edits (moves, removals): only contiguous runs of
 * two or more exercises stay grouped, and groups are renumbered 1, 2, 3… in order.
 */
export function normalizeSupersets(groups: SupersetGroups): (number | null)[] {
  const out: (number | null)[] = groups.map(() => null);
  let next = 1;
  let i = 0;
  while (i < groups.length) {
    const g = groups[i];
    let j = i + 1;
    if (g != null) while (j < groups.length && groups[j] === g) j++;
    if (g != null && j - i >= 2) {
      for (let k = i; k < j; k++) out[k] = next;
      next++;
    }
    i = j;
  }
  return out;
}

/** True when exercise `i` is in the same superset as exercise `i + 1`. */
export function isLinkedToNext(groups: SupersetGroups, i: number): boolean {
  const g = groups[i];
  return g != null && groups[i + 1] === g;
}

/**
 * Link or unlink exercise `i` with the next one. Linking joins (or extends) a
 * superset; unlinking splits the superset at that point.
 */
export function toggleSupersetLink(groups: SupersetGroups, i: number): (number | null)[] {
  if (i < 0 || i >= groups.length - 1) return normalizeSupersets(groups);
  const links = groups.slice(0, -1).map((_, k) => isLinkedToNext(groups, k));
  links[i] = !links[i];
  const out: (number | null)[] = [];
  let group = 0;
  for (let k = 0; k < groups.length; k++) {
    const linkedPrev = k > 0 && links[k - 1];
    const linkedNext = k < links.length && links[k];
    if (!linkedPrev && linkedNext) group++;
    out.push(linkedPrev || linkedNext ? group : null);
  }
  return out;
}

export interface SupersetPosition {
  /** Normalized group number, or null when not in a superset. */
  group: number | null;
  /** Superset letter (A, B, C…) for display, or null. */
  letter: string | null;
  first: boolean;
  last: boolean;
}

/** Display info per exercise: which superset it is in and whether it opens/closes it. */
export function supersetPositions(groups: SupersetGroups): SupersetPosition[] {
  const norm = normalizeSupersets(groups);
  return norm.map((g, i) => ({
    group: g,
    letter: g == null ? null : String.fromCharCode(64 + ((g - 1) % 26) + 1),
    first: g != null && norm[i - 1] !== g,
    last: g != null && norm[i + 1] !== g,
  }));
}
