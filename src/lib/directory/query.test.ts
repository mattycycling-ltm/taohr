import { describe, expect, test } from "vitest";
import { buildSearchFilter, escapeSearchTerm, parseDirectoryParams } from "./query";

const DEPT = "3f1c2a7e-5b8d-4c1a-9e2f-0a1b2c3d4e5f";

describe("parseDirectoryParams", () => {
  test("defaults when params empty", () => {
    expect(parseDirectoryParams({})).toEqual({
      q: "",
      department: null,
      status: "active",
      type: null,
      sort: "name",
      page: 1,
    });
  });

  test("keeps valid values", () => {
    expect(
      parseDirectoryParams({ q: "  santos ", department: DEPT, status: "all", type: "regular", sort: "title", page: "3" }),
    ).toEqual({ q: "santos", department: DEPT, status: "all", type: "regular", sort: "title", page: 3 });
  });

  test("invalid status falls back to active", () => {
    expect(parseDirectoryParams({ status: "deleted" }).status).toBe("active");
  });

  test("invalid sort, type and department fall back to defaults", () => {
    const p = parseDirectoryParams({ sort: "salary", type: "intern", department: "not-a-uuid" });
    expect(p.sort).toBe("name");
    expect(p.type).toBeNull();
    expect(p.department).toBeNull();
  });

  test('page "abc" becomes 1', () => {
    expect(parseDirectoryParams({ page: "abc" }).page).toBe(1);
  });

  test('page "-3" becomes 1', () => {
    expect(parseDirectoryParams({ page: "-3" }).page).toBe(1);
  });

  test("uses the first value when a param is repeated", () => {
    expect(parseDirectoryParams({ q: ["ana", "ben"] }).q).toBe("ana");
  });

  test("search text is capped at 100 characters", () => {
    expect(parseDirectoryParams({ q: "x".repeat(150) }).q).toHaveLength(100);
  });
});

describe("escapeSearchTerm", () => {
  test("escapes ilike wildcards so they match literally", () => {
    const out = escapeSearchTerm("50%_off");
    expect(out).toContain("\\\\%");
    expect(out).toContain("\\\\_");
  });

  test("wraps the term in quotes so commas and parentheses can't break the filter", () => {
    expect(escapeSearchTerm("a,b) or (x")).toBe('"%a,b) or (x%"');
  });

  test("escapes double quotes and backslashes", () => {
    expect(escapeSearchTerm('say "hi" \\')).toBe('"%say \\"hi\\" \\\\\\\\%"');
  });
});

describe("buildSearchFilter", () => {
  test("searches names, job title and work email", () => {
    expect(buildSearchFilter("ana")).toBe(
      'first_name.ilike."%ana%",last_name.ilike."%ana%",preferred_name.ilike."%ana%",job_title.ilike."%ana%",work_email.ilike."%ana%"',
    );
  });
});
