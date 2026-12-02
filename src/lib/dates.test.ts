import { describe, expect, test } from "vitest";
import { todayInManila, yearsBefore } from "./dates";

describe("todayInManila", () => {
  test("uses Manila's date, not UTC's, just after Manila midnight", () => {
    // 16:30 UTC on 1 Dec is 00:30 on 2 Dec in Manila (UTC+8).
    expect(todayInManila(new Date("2026-12-01T16:30:00Z"))).toBe("2026-12-02");
  });

  test("same day when it is daytime in both", () => {
    expect(todayInManila(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12-01");
  });
});

describe("yearsBefore", () => {
  test("subtracts whole years from a YYYY-MM-DD date", () => {
    expect(yearsBefore("2026-12-02", 18)).toBe("2008-12-02");
  });

  test("29 February rolls to 28 February in a non-leap year", () => {
    expect(yearsBefore("2028-02-29", 1)).toBe("2027-02-28");
  });
});
