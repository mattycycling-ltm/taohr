import { beforeAll, describe, expect, test } from "vitest";
import { adminClient, anonClient, personaEmployeeId, resetDemo, SEED } from "./helpers";

const admin = adminClient();

async function count(table: string) {
  const { count: n, error } = await admin.from(table).select("*", { count: "exact", head: true });
  if (error) throw error;
  return n ?? 0;
}

describe("schema and seed", () => {
  beforeAll(resetDemo);

  test("seeds about 40 employees across 7 departments", async () => {
    const employees = await count("employees");
    expect(employees).toBeGreaterThanOrEqual(35);
    expect(employees).toBeLessThanOrEqual(45);
    expect(await count("departments")).toBe(7);
  });

  test("persona reporting shape", async () => {
    const { data: employee } = await admin.from("employees").select("manager_id").eq("id", SEED.employee).single();
    expect(employee?.manager_id).toBe(SEED.manager);

    const { data: direct } = await admin.from("employees").select("id").eq("manager_id", SEED.manager);
    expect(direct?.length).toBeGreaterThanOrEqual(3);

    const directIds = (direct ?? []).map((r) => r.id as string);
    const { data: indirect } = await admin.from("employees").select("id").in("manager_id", directIds);
    expect(indirect?.length).toBeGreaterThanOrEqual(1);
  });

  test("every employee has employment, personal, government ID and emergency contact rows", async () => {
    const employees = await count("employees");
    expect(await count("employee_employment")).toBe(employees);
    expect(await count("employee_personal")).toBe(employees);
    expect(await count("employee_government_ids")).toBe(employees);
    const { data } = await admin.from("emergency_contacts").select("employee_id");
    expect(new Set((data ?? []).map((r) => r.employee_id)).size).toBe(employees);
  });

  test("reset is deterministic", async () => {
    const before = await personaEmployeeId("employee");
    await resetDemo();
    expect(await personaEmployeeId("employee")).toBe(before);
    expect(before).toBe(SEED.employee);
  });

  test("rejects invalid SSS format", async () => {
    const { error } = await admin.from("employee_government_ids").update({ sss_no: "123" }).eq("employee_id", SEED.employee);
    expect(error?.code).toBe("23514");
  });

  test("rejects separation before hire", async () => {
    const { error } = await admin
      .from("employee_employment")
      .update({ separation_date: "2000-01-01" })
      .eq("employee_id", SEED.employee);
    expect(error?.code).toBe("23514");
  });

  test("rejects hire date in the future", async () => {
    const { error } = await admin.from("employee_employment").update({ hire_date: "2999-01-01" }).eq("employee_id", SEED.employee);
    expect(error?.code).toBe("23514");
  });

  test("rejects employee under 18", async () => {
    const tenYearsAgo = `${new Date().getUTCFullYear() - 10}-06-15`;
    const { error } = await admin.from("employee_personal").update({ birth_date: tenYearsAgo }).eq("employee_id", SEED.employee);
    expect(error?.code).toBe("23514");
  });

  test("rejects self as manager", async () => {
    const { error } = await admin.from("employees").update({ manager_id: SEED.employee }).eq("id", SEED.employee);
    expect(error).not.toBeNull();
  });

  test("rejects reporting cycle", async () => {
    const { error } = await admin.from("employees").update({ manager_id: SEED.employee }).eq("id", SEED.ceo);
    expect(error?.message).toContain("Reporting line would create a cycle");
  });

  test("rejects duplicate work email, ignoring case", async () => {
    const { data } = await admin.from("employees").select("work_email").eq("id", SEED.manager).single();
    const { error } = await admin
      .from("employees")
      .update({ work_email: String(data?.work_email).toUpperCase() })
      .eq("id", SEED.employee);
    expect(error?.code).toBe("23505");
  });

  test("anon client reads nothing", async () => {
    const { data } = await anonClient().from("employees").select("id");
    expect(data ?? []).toHaveLength(0);
  });
});
