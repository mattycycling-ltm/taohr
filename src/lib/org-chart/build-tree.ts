export type OrgRow = { id: string; managerId: string | null; name: string; jobTitle: string; department: string };
export type OrgNode = { id: string; name: string; jobTitle: string; department: string; reports: OrgNode[] };

/**
 * Builds the reporting tree. Roots are people with no manager, or whose manager isn't in `rows`
 * (for example an inactive manager). Each person appears once, even if the data has a cycle.
 */
export function buildOrgTree(rows: OrgRow[]): OrgNode[] {
  const ids = new Set(rows.map((r) => r.id));
  const childrenOf = new Map<string | null, OrgRow[]>();
  for (const row of rows) {
    const parent = row.managerId && ids.has(row.managerId) ? row.managerId : null;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), row]);
  }

  const placed = new Set<string>();
  const build = (parent: string | null): OrgNode[] =>
    (childrenOf.get(parent) ?? [])
      .filter((row) => !placed.has(row.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((row) => {
        placed.add(row.id);
        return { id: row.id, name: row.name, jobTitle: row.jobTitle, department: row.department, reports: build(row.id) };
      });

  const tree = build(null);

  // People stuck in a cycle never hang off a root; show each such group from one member so nobody disappears.
  for (const row of rows) {
    if (!placed.has(row.id)) {
      placed.add(row.id);
      tree.push({ id: row.id, name: row.name, jobTitle: row.jobTitle, department: row.department, reports: build(row.id) });
    }
  }
  return tree;
}
