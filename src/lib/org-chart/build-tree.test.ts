import { describe, expect, test } from "vitest";
import { buildOrgTree, type OrgRow } from "./build-tree";

const row = (id: string, managerId: string | null, name = id): OrgRow => ({
  id,
  managerId,
  name,
  jobTitle: "Title",
  department: "Dept",
});

const names = (nodes: { name: string }[]) => nodes.map((n) => n.name);

describe("buildOrgTree", () => {
  test("single root with nested reports", () => {
    const tree = buildOrgTree([row("ceo", null), row("head", "ceo"), row("lead", "head"), row("agent", "lead")]);
    expect(names(tree)).toEqual(["ceo"]);
    expect(names(tree[0].reports)).toEqual(["head"]);
    expect(names(tree[0].reports[0].reports[0].reports)).toEqual(["agent"]);
  });

  test("orphan whose manager is filtered out becomes a root", () => {
    const tree = buildOrgTree([row("ceo", null), row("orphan", "inactive-manager")]);
    expect(names(tree)).toEqual(["ceo", "orphan"]);
  });

  test("children sorted by name", () => {
    const tree = buildOrgTree([row("ceo", null), row("c", "ceo", "Carla"), row("a", "ceo", "Alvin"), row("b", "ceo", "Bea")]);
    expect(names(tree[0].reports)).toEqual(["Alvin", "Bea", "Carla"]);
  });

  test("does not loop on a cycle in input", () => {
    const tree = buildOrgTree([row("a", "b"), row("b", "a"), row("ceo", null)]);
    const count = (nodes: { reports: unknown[] }[]): number =>
      nodes.reduce((sum, n) => sum + 1 + count(n.reports as { reports: unknown[] }[]), 0);
    expect(count(tree)).toBe(3);
  });
});
