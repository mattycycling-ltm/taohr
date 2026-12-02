import { describe, expect, test } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  test("later Tailwind classes win over conflicting earlier ones", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
});
