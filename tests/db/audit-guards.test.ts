import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { adminClient, resetDemo, SEED, signInAs } from "./helpers";

// The same cases as tests/sql/audit-guards.test.ts, but through supabase-js against the hosted
// dev project. Each test starts from freshly reset demo data.

const LOCKED = "Demo accounts are locked so the demo keeps working.";
const OPERATIONS = "d0000000-0000-4000-8000-000000000002";
const FINANCE = "d0000000-0000-4000-8000-000000000006";

const payload = (tin = "123-456-789-000") => ({
  employee: {
    first_name: "Liza",
    last_name: "Mercado",
    job_title: "Customer Service Representative",
    department_id: OPERATIONS,
    manager_id: SEED.manager,
    work_email: "liza.mercado@bituin.test",
  },
  employment: { employee_no: "BCS-0099", employment_type: "probationary", hire_date: "2026-11-02" },
  personal: { birth_date: "1998-04-12", city: "Pasig" },
  government_ids: { sss_no: "34-1234567-8", philhealth_no: "12-345678901-2", pagibig_no: "1234-5678-9012", tin },
  emergency_contacts: [{ name: "Rosa Mercado", relationship: "Mother", phone: "+63 918 555 0299" }],
});

const admin = adminClient();
let hr: SupabaseClient;
let employee: SupabaseClient;

beforeAll(async () => {
  hr = await signInAs("hr");
  employee = await signInAs("employee");
});
beforeEach(resetDemo);

async function employeeCount() {
  const { count } = await admin.from("employees").select("*", { count: "exact", head: true });
  return count ?? 0;
}

describe("audit trail", () => {
  test("HR edit of job_title writes audit row with only job_title in changes", async () => {
    await hr.from("employees").update({ job_title: "Quality Analyst" }).eq("id", SEED.outsider);
    const { data } = await hr.from("audit_log").select("*").eq("record_id", SEED.outsider);
    expect(data).toHaveLength(1);
    expect(Object.keys(data![0].changes.new)).toEqual(["job_title"]);
    expect(data![0].changes.new.job_title).toBe("Quality Analyst");
  });

  test("audit for gov ID change hides values", async () => {
    await hr.rpc("hr_set_government_ids", {
      target: SEED.outsider,
      sss: "34-1234567-8",
      philhealth: "12-345678901-2",
      pagibig: "1234-5678-9012",
      tin_no: "123-456-789-000",
    });
    const { data } = await hr.from("audit_log").select("changes").eq("table_name", "employee_government_ids");
    const text = JSON.stringify(data);
    expect(text).toContain("(changed)");
    expect(text).not.toMatch(/\d{2}-\d{7}-\d/);
  });

  test("reset_demo leaves audit_log empty", async () => {
    await hr.from("employees").update({ job_title: "Changed" }).eq("id", SEED.outsider);
    await resetDemo();
    const { count } = await admin.from("audit_log").select("*", { count: "exact", head: true });
    expect(count).toBe(0);
  });
});

describe("demo persona guards", () => {
  test("HR cannot deactivate a persona", async () => {
    const { error } = await hr.from("employees").update({ status: "inactive" }).eq("id", SEED.employee);
    expect(error?.message).toContain(LOCKED);
  });

  test("HR cannot move a persona", async () => {
    const { error } = await hr.from("employees").update({ department_id: FINANCE }).eq("id", SEED.employee);
    expect(error?.message).toContain(LOCKED);
  });

  test("HR cannot change a persona's role", async () => {
    const { data } = await admin.from("employees").select("user_id").eq("id", SEED.employee).single();
    const { error } = await hr.from("user_roles").update({ role: "hr_admin" }).eq("user_id", data!.user_id);
    expect(error?.message).toContain(LOCKED);
  });

  test("HR can edit persona job_title", async () => {
    const { data, error } = await hr.from("employees").update({ job_title: "Senior Agent" }).eq("id", SEED.employee).select("id");
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
});

describe("hr_create_employee", () => {
  test("creates all related rows", async () => {
    const { data: id, error } = await hr.rpc("hr_create_employee", { payload: payload() });
    expect(error).toBeNull();
    for (const table of ["employee_employment", "employee_personal", "employee_government_ids", "emergency_contacts"]) {
      const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq("employee_id", id);
      expect(count, table).toBe(1);
    }
  });

  test("rolls back everything when gov ID is invalid", async () => {
    const before = await employeeCount();
    const { error } = await hr.rpc("hr_create_employee", { payload: payload("123") });
    expect(error?.code).toBe("23514");
    expect(await employeeCount()).toBe(before);
  });

  test("as employee persona is rejected", async () => {
    const { error } = await employee.rpc("hr_create_employee", { payload: payload() });
    expect(error?.message).toContain("Not allowed");
  });
});

describe("hr_deactivate_employee", () => {
  test("refuses manager with active reports", async () => {
    const { error } = await hr.rpc("hr_deactivate_employee", { target: SEED.seniorAgent, separation: "2026-12-01" });
    expect(error?.message).toMatch(/Reassign 2 direct reports before deactivating/);
  });

  test("deactivates a leaf employee", async () => {
    const { error } = await hr.rpc("hr_deactivate_employee", { target: SEED.leaf, separation: "2026-12-01" });
    expect(error).toBeNull();
    const { data } = await admin.from("employees").select("status").eq("id", SEED.leaf).single();
    expect(data?.status).toBe("inactive");
  });
});

describe("reset_demo access", () => {
  test("HR can call reset_demo; employee cannot", async () => {
    expect((await hr.rpc("reset_demo")).error).toBeNull();
    expect((await employee.rpc("reset_demo")).error?.message).toContain("Not allowed");
  });
});
