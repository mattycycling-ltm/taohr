import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";
import { affected, as, count, createDatabase, errorOf, rows, SEED } from "./harness";

const LOCKED = "Demo accounts are locked so the demo keeps working.";

let db: PGlite;
beforeAll(async () => {
  db = await createDatabase();
});

type AuditRow = { action: string; table_name: string; record_id: string; actor_user_id: string | null; changes: unknown };

const payload = (overrides: Record<string, unknown> = {}) => ({
  employee: {
    first_name: "Liza",
    last_name: "Mercado",
    job_title: "Customer Service Representative",
    department_id: SEED.operations,
    manager_id: SEED.manager,
    work_email: "liza.mercado@bituin.test",
  },
  employment: { employee_no: "BCS-0099", employment_type: "probationary", hire_date: "2026-11-02" },
  personal: { birth_date: "1998-04-12", city: "Pasig" },
  government_ids: {
    sss_no: "34-1234567-8",
    philhealth_no: "12-345678901-2",
    pagibig_no: "1234-5678-9012",
    tin: "123-456-789-000",
  },
  emergency_contacts: [
    { name: "Rosa Mercado", relationship: "Mother", phone: "+63 918 555 0299" },
    { name: "Paolo Mercado", relationship: "Brother", phone: "+63 918 555 0298" },
  ],
  ...overrides,
});

describe("audit trail", () => {
  test("HR edit of job_title writes one audit row with only job_title in changes", async () => {
    const audit = await as(db, "hr", async () => {
      await db.query("update employees set job_title = 'Quality Analyst' where id = $1", [SEED.outsider]);
      return rows<AuditRow>(db, "select * from audit_log where record_id = $1", [SEED.outsider]);
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "update", table_name: "employees" });
    expect(audit[0].actor_user_id).not.toBeNull();
    expect(audit[0].changes).toEqual({
      old: { job_title: "Customer Service Representative" },
      new: { job_title: "Quality Analyst" },
    });
  });

  test("an update that changes nothing writes no audit row", async () => {
    const n = await as(db, "hr", async () => {
      await db.query("update employees set job_title = job_title where id = $1", [SEED.outsider]);
      return count(db, "select count(*) n from audit_log");
    });
    expect(n).toBe(0);
  });

  test("audit for a government ID change hides the values", async () => {
    const audit = await as(db, "hr", async () => {
      await db.query(
        "select hr_set_government_ids($1, '34-1234567-8', '12-345678901-2', '1234-5678-9012', '123-456-789-000')",
        [SEED.outsider],
      );
      return rows<AuditRow>(db, "select * from audit_log where table_name = 'employee_government_ids'");
    });
    expect(audit).toHaveLength(1);
    const text = JSON.stringify(audit[0].changes);
    expect(text).toContain("(changed)");
    expect(text).not.toMatch(/\d{2}-\d{7}-\d/);
  });

  test("a delete is audited with the old values", async () => {
    const audit = await as(db, "employee", async () => {
      await db.query("delete from emergency_contacts where employee_id = $1", [SEED.employee]);
      return as2Hr();
    });
    expect(audit.length).toBeGreaterThanOrEqual(1);
    expect(audit[0].action).toBe("delete");
    expect(audit[0].changes).toHaveProperty("old.name");
    expect(audit[0].changes).not.toHaveProperty("new");

    // The employee can't read the audit log, so switch to the service role inside the same transaction.
    async function as2Hr() {
      await db.exec("set local role service_role");
      return rows<AuditRow>(db, "select * from audit_log where table_name = 'emergency_contacts'");
    }
  });

  test("reset_demo leaves audit_log empty", async () => {
    const n = await as(db, "service", async () => {
      await db.query("update employees set job_title = 'Changed' where id = $1", [SEED.outsider]);
      await db.exec("select reset_demo()");
      return count(db, "select count(*) n from audit_log");
    });
    expect(n).toBe(0);
  });
});

describe("demo persona guards", () => {
  test("HR cannot deactivate a persona", async () => {
    expect(await errorOf(db, "hr", "update employees set status = 'inactive' where id = $1", [SEED.employee])).toContain(LOCKED);
  });

  test("HR cannot move a persona to another department or manager", async () => {
    expect(await errorOf(db, "hr", "update employees set department_id = $2 where id = $1", [SEED.employee, SEED.finance])).toContain(LOCKED);
    expect(await errorOf(db, "hr", "update employees set manager_id = $2 where id = $1", [SEED.employee, SEED.ceo])).toContain(LOCKED);
  });

  test("HR cannot change or remove a persona's role", async () => {
    const who = "(select user_id from employees where id = $1)";
    expect(await errorOf(db, "hr", `update user_roles set role = 'hr_admin' where user_id = ${who}`, [SEED.employee])).toContain(LOCKED);
    expect(await errorOf(db, "hr", `delete from user_roles where user_id = ${who}`, [SEED.manager])).toContain(LOCKED);
  });

  test("HR cannot delete a persona or set their separation date", async () => {
    expect(await errorOf(db, "hr", "delete from employees where id = $1", [SEED.manager])).toContain(LOCKED);
    expect(
      await errorOf(db, "hr", "update employee_employment set separation_date = hire_date + 30 where employee_id = $1", [SEED.hr]),
    ).toContain(LOCKED);
  });

  test("HR can edit a persona's job_title", async () => {
    const n = await as(db, "hr", () => affected(db, "update employees set job_title = 'Senior Agent' where id = $1", [SEED.employee]));
    expect(n).toBe(1);
  });

  test("HR can still deactivate someone who is not a persona", async () => {
    const n = await as(db, "hr", () => affected(db, "update employees set status = 'inactive' where id = $1", [SEED.leaf]));
    expect(n).toBe(1);
  });
});

describe("hr_create_employee", () => {
  test("creates the employee and all related rows", async () => {
    const result = await as(db, "hr", async () => {
      const [{ id }] = await rows<{ id: string }>(db, "select hr_create_employee($1::jsonb) as id", [JSON.stringify(payload())]);
      await db.exec("set local role service_role");
      return {
        employee: await rows(db, "select first_name, status, manager_id from employees where id = $1", [id]),
        employment: await count(db, "select count(*) n from employee_employment where employee_id = $1", [id]),
        personal: await rows(db, "select city, sex from employee_personal where employee_id = $1", [id]),
        ids: await count(db, "select count(*) n from employee_government_ids where employee_id = $1", [id]),
        contacts: await count(db, "select count(*) n from emergency_contacts where employee_id = $1", [id]),
        total: await count(db, "select count(*) n from employees"),
      };
    });
    expect(result.employee).toEqual([{ first_name: "Liza", status: "active", manager_id: SEED.manager }]);
    expect(result.employment).toBe(1);
    expect(result.personal).toEqual([{ city: "Pasig", sex: null }]);
    expect(result.ids).toBe(1);
    expect(result.contacts).toBe(2);
    expect(result.total).toBe(41);
  });

  test("rolls back everything when a government ID is invalid", async () => {
    const bad = payload({ government_ids: { ...payload().government_ids, tin: "123" } });
    const outcome = await as(db, "hr", async () => {
      await db.exec("savepoint before_create");
      let message = "";
      try {
        await db.query("select hr_create_employee($1::jsonb)", [JSON.stringify(bad)]);
      } catch (e) {
        message = (e as Error).message;
        await db.exec("rollback to savepoint before_create");
      }
      return { message, total: await count(db, "select count(*) n from employees") };
    });
    expect(outcome.message).toMatch(/check constraint/);
    expect(outcome.total).toBe(40);
  });

  test("is rejected for the employee and manager personas", async () => {
    const sql = "select hr_create_employee($1::jsonb)";
    expect(await errorOf(db, "employee", sql, [JSON.stringify(payload())])).toContain("Not allowed");
    expect(await errorOf(db, "manager", sql, [JSON.stringify(payload())])).toContain("Not allowed");
    expect(await errorOf(db, "anon", sql, [JSON.stringify(payload())])).toMatch(/permission denied|Not allowed/);
  });
});

describe("hr_deactivate_employee", () => {
  test("refuses a manager who still has active direct reports, and says how many", async () => {
    const message = await errorOf(db, "hr", "select hr_deactivate_employee($1, '2026-12-01')", [SEED.seniorAgent]);
    expect(message).toMatch(/Reassign 2 direct reports before deactivating/);
  });

  test("deactivates a leaf employee and records the separation date", async () => {
    const result = await as(db, "hr", async () => {
      await db.query("select hr_deactivate_employee($1, '2026-12-01')", [SEED.leaf]);
      return rows(
        db,
        `select e.status, m.separation_date::text as separation_date
         from employees e join employee_employment m on m.employee_id = e.id where e.id = $1`,
        [SEED.leaf],
      );
    });
    expect(result).toEqual([{ status: "inactive", separation_date: "2026-12-01" }]);
  });

  test("is locked for personas and rejected for non-HR", async () => {
    expect(await errorOf(db, "hr", "select hr_deactivate_employee($1, '2026-12-01')", [SEED.employee])).toContain(LOCKED);
    expect(await errorOf(db, "manager", "select hr_deactivate_employee($1, '2026-12-01')", [SEED.leaf])).toContain("Not allowed");
  });
});

describe("reset_demo access", () => {
  test("HR and the service role can run it", async () => {
    expect(await errorOf(db, "hr", "select reset_demo()")).toBe("");
    expect(await errorOf(db, "service", "select reset_demo()")).toBe("");
  });

  test("employee, manager and anon cannot", async () => {
    expect(await errorOf(db, "employee", "select reset_demo()")).toContain("Not allowed");
    expect(await errorOf(db, "manager", "select reset_demo()")).toContain("Not allowed");
    expect(await errorOf(db, "anon", "select reset_demo()")).toMatch(/permission denied|Not allowed/);
  });

  test("nobody can call the internal seeding function directly", async () => {
    expect(await errorOf(db, "hr", "select reset_demo_seed()")).toMatch(/permission denied/);
  });
});
