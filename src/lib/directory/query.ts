import { EMPLOYMENT_TYPES, type EmploymentType } from "@/lib/types";

export const DIRECTORY_PAGE_SIZE = 20;

const STATUSES = ["active", "inactive", "all"] as const;
const SORTS = ["name", "department", "title"] as const;
const MAX_SEARCH_LENGTH = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DirectoryParams = {
  q: string;
  department: string | null;
  status: (typeof STATUSES)[number];
  type: EmploymentType | null;
  sort: (typeof SORTS)[number];
  page: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(options: readonly T[], value: string | undefined): T | undefined {
  return options.find((o) => o === value);
}

/** Turns the URL's search params into safe, typed directory filters. Bad values fall back to defaults. */
export function parseDirectoryParams(searchParams: SearchParams): DirectoryParams {
  const department = first(searchParams.department);
  const page = Number.parseInt(first(searchParams.page) ?? "", 10);

  return {
    q: (first(searchParams.q) ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
    department: department && UUID.test(department) ? department : null,
    status: oneOf(STATUSES, first(searchParams.status)) ?? "active",
    type: oneOf(EMPLOYMENT_TYPES, first(searchParams.type)) ?? null,
    sort: oneOf(SORTS, first(searchParams.sort)) ?? "name",
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

/**
 * Makes user text safe to use as an `ilike` value inside a PostgREST `or=(...)` filter.
 * 1. Escape `\`, `%` and `_` so they match literally in ILIKE.
 * 2. Wrap in `%…%` for "contains".
 * 3. Quote it for PostgREST (escaping `\` and `"`), so commas and parentheses can't end the filter.
 */
export function escapeSearchTerm(q: string): string {
  const likePattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return `"${likePattern.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

const SEARCH_COLUMNS = ["first_name", "last_name", "preferred_name", "job_title", "work_email"] as const;

/** The value for `.or()` that searches the directory columns. */
export function buildSearchFilter(q: string): string {
  const term = escapeSearchTerm(q);
  return SEARCH_COLUMNS.map((column) => `${column}.ilike.${term}`).join(",");
}
