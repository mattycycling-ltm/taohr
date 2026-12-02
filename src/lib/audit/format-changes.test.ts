import { describe, expect, test } from "vitest";
import { formatChanges } from "./format-changes";

describe("formatChanges", () => {
  test("update lists only changed fields with labels", () => {
    expect(
      formatChanges("update", { old: { job_title: "Agent" }, new: { job_title: "Team Lead" } }),
    ).toEqual([{ field: "Job title", before: "Agent", after: "Team Lead" }]);
  });

  test('insert shows "—" before', () => {
    expect(formatChanges("insert", { new: { first_name: "Ana" } })).toEqual([
      { field: "First name", before: "—", after: "Ana" },
    ]);
  });

  test('delete shows "—" after', () => {
    expect(formatChanges("delete", { old: { relationship: "Mother" } })).toEqual([
      { field: "Relationship", before: "Mother", after: "—" },
    ]);
  });

  test("null values show as —", () => {
    expect(formatChanges("update", { old: { manager_id: null }, new: { manager_id: "x" } })).toEqual([
      { field: "Manager", before: "—", after: "x" },
    ]);
  });

  test("unknown columns get a readable label", () => {
    expect(formatChanges("update", { old: { postal_code: "1600" }, new: { postal_code: "1605" } })[0].field).toBe(
      "Postal code",
    );
  });

  test("null changes returns []", () => {
    expect(formatChanges("reveal_gov_id", null)).toEqual([]);
  });
});
