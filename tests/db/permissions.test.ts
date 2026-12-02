import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, test } from "vitest";
import { adminClient, resetDemo, SEED, signInAs } from "./helpers";

// Permission matrix: design spec §7.3. Each test signs in as a demo persona and checks
// what the database itself allows. The UI is never trusted to hide things.

const GOV_IDS = {
  sss: "34-1234567-8",
  philhealth: "12-345678901-2",
  pagibig: "1234-5678-9012",
  tin_no: "123-456-789-000",
};

async function rows(client: SupabaseClient, table: string, employeeId?: string) {
  let query = client.from(table).select("*");
  if (employeeId) query = query.eq(table === "employees" ? "id" : "employee_id", employeeId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

beforeAll(resetDemo);

describe("employee persona", () => {
  let db: SupabaseClient;
  beforeAll(async () => {
    db = await signInAs("employee");
  });

  test("can read all directory rows", async () => {
    expect(await rows(db, "employees")).toHaveLength(40);
  });

  test("can read own personal, employment and emergency contacts", async () => {
    expect(await rows(db, "employee_personal", SEED.employee)).toHaveLength(1);
    expect(await rows(db, "employee_employment", SEED.employee)).toHaveLength(1);
    expect((await rows(db, "emergency_contacts", SEED.employee)).length).toBeGreaterThanOrEqual(1);
  });

  test("cannot read outsider's personal, employment or emergency contacts", async () => {
    expect(await rows(db, "employee_personal", SEED.outsider)).toHaveLength(0);
    expect(await rows(db, "employee_employment", SEED.outsider)).toHaveLength(0);
    expect(await rows(db, "emergency_contacts", SEED.outsider)).toHaveLength(0);
  });

  test("cannot read any role but own", async () => {
    expect(await rows(db, "user_roles")).toHaveLength(1);
  });

  test("cannot update own employees row", async () => {
    await db.from("employees").update({ job_title: "CEO" }).eq("id", SEED.employee);
    const [row] = await rows(adminClient(), "employees", SEED.employee);
    expect(row.job_title).not.toBe("CEO");
  });

  test("can update own personal phone", async () => {
    const { data, error } = await db
      .from("employee_personal")
      .update({ personal_phone: "+63 917 000 0000" })
      .eq("employee_id", SEED.employee)
      .select("personal_phone");
    expect(error).toBeNull();
    expect(data).toEqual([{ personal_phone: "+63 917 000 0000" }]);
  });

  test("cannot update teammate's personal row", async () => {
    await db.from("employee_personal").update({ personal_phone: "x" }).eq("employee_id", SEED.teammate);
    const [row] = await rows(adminClient(), "employee_personal", SEED.teammate);
    expect(row.personal_phone).not.toBe("x");
  });

  test("cannot select employee_government_ids directly", async () => {
    const { data } = await db.from("employee_government_ids").select("*");
    expect(data ?? []).toHaveLength(0);
  });

  test("get_government_ids(self) returns masked values", async () => {
    const { data, error } = await db.rpc("get_government_ids", { target: SEED.employee });
    expect(error).toBeNull();
    expect(data[0].sss_no).toMatch(/^••-••••\d{3}-\d$/);
  });

  test("get_government_ids(outsider) raises", async () => {
    const { error } = await db.rpc("get_government_ids", { target: SEED.outsider });
    expect(error?.message).toContain("Not allowed");
  });

  test("cannot change government IDs", async () => {
    const { error } = await db.rpc("hr_set_government_ids", { target: SEED.employee, ...GOV_IDS });
    expect(error?.message).toContain("Not allowed");
  });

  test("cannot read audit_log", async () => {
    expect(await rows(db, "audit_log")).toHaveLength(0);
  });

  test("cannot insert employees", async () => {
    const { error } = await db.from("employees").insert({
      first_name: "Test",
      last_name: "Person",
      job_title: "Agent",
      department_id: "d0000000-0000-4000-8000-000000000002",
      work_email: "test.person@bituin.test",
    });
    expect(error?.code).toBe("42501");
  });
});

describe("manager persona", () => {
  let db: SupabaseClient;
  beforeAll(async () => {
    db = await signInAs("manager");
  });

  test("can read team employment and emergency contacts, including an indirect report", async () => {
    for (const id of [SEED.employee, SEED.teammate, SEED.indirectReport]) {
      expect(await rows(db, "employee_employment", id)).toHaveLength(1);
      expect((await rows(db, "emergency_contacts", id)).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("cannot read team personal rows", async () => {
    expect(await rows(db, "employee_personal", SEED.employee)).toHaveLength(0);
    expect(await rows(db, "employee_personal", SEED.indirectReport)).toHaveLength(0);
  });

  test("cannot read outsider employment", async () => {
    expect(await rows(db, "employee_employment", SEED.outsider)).toHaveLength(0);
  });

  test("get_government_ids(teammate) raises", async () => {
    const { error } = await db.rpc("get_government_ids", { target: SEED.teammate });
    expect(error?.message).toContain("Not allowed");
  });

  test("cannot update team employees", async () => {
    await db.from("employees").update({ job_title: "Changed" }).eq("id", SEED.employee);
    const [row] = await rows(adminClient(), "employees", SEED.employee);
    expect(row.job_title).not.toBe("Changed");
  });
});

describe("hr persona", () => {
  let db: SupabaseClient;
  beforeAll(async () => {
    await resetDemo();
    db = await signInAs("hr");
  });

  test("can read every table for any employee", async () => {
    for (const table of ["employees", "employee_employment", "employee_personal", "emergency_contacts"]) {
      expect((await rows(db, table, SEED.outsider)).length).toBeGreaterThanOrEqual(1);
    }
    expect(await rows(db, "user_roles")).toHaveLength(3);
  });

  test("get_government_ids(any, reveal true) returns full numbers and writes one audit row", async () => {
    const { data, error } = await db.rpc("get_government_ids", { target: SEED.outsider, reveal: true });
    expect(error).toBeNull();
    expect(data[0].sss_no).toMatch(/^\d{2}-\d{7}-\d$/);

    const { data: audit } = await db
      .from("audit_log")
      .select("*")
      .eq("action", "reveal_gov_id")
      .eq("record_id", SEED.outsider);
    expect(audit).toHaveLength(1);
  });

  test("can change government IDs through hr_set_government_ids", async () => {
    const { error } = await db.rpc("hr_set_government_ids", { target: SEED.outsider, ...GOV_IDS });
    expect(error).toBeNull();
  });

  test("can update an employee's job_title", async () => {
    const { data, error } = await db
      .from("employees")
      .update({ job_title: "Senior Customer Service Agent" })
      .eq("id", SEED.employee)
      .select("job_title");
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  test("can read audit_log", async () => {
    expect((await rows(db, "audit_log")).length).toBeGreaterThanOrEqual(1);
  });

  test("cannot write audit_log directly", async () => {
    const { error } = await db.from("audit_log").insert({ action: "update", table_name: "employees" });
    expect(error?.code).toBe("42501");
  });
});
