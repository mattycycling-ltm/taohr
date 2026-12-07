import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";
import { affected, as, count, createDatabase, errorOf, rows, SEED } from "./harness";

// Permission matrix: design spec §7.3. Each test acts as a demo persona and checks what the
// database itself allows. The UI is never trusted to hide things.

let db: PGlite;
beforeAll(async () => {
  db = await createDatabase();
});

const SET_IDS = "select hr_set_government_ids($1, '34-1234567-8', '12-345678901-2', '1234-5678-9012', '123-456-789-000')";
const n = (who: Parameters<typeof as>[1], table: string, employeeId?: string) =>
  as(db, who, () =>
    employeeId
      ? count(db, `select count(*) n from ${table} where employee_id = $1`, [employeeId])
      : count(db, `select count(*) n from ${table}`),
  );

describe("employee persona", () => {
  test("can read all directory rows", async () => {
    expect(await n("employee", "employees")).toBe(40);
  });

  test("can read own personal, employment and emergency contacts", async () => {
    expect(await n("employee", "employee_personal", SEED.employee)).toBe(1);
    expect(await n("employee", "employee_employment", SEED.employee)).toBe(1);
    expect(await n("employee", "emergency_contacts", SEED.employee)).toBeGreaterThanOrEqual(1);
  });

  test("cannot read an outsider's or a teammate's private rows", async () => {
    for (const id of [SEED.outsider, SEED.teammate]) {
      expect(await n("employee", "employee_personal", id)).toBe(0);
      expect(await n("employee", "employee_employment", id)).toBe(0);
      expect(await n("employee", "emergency_contacts", id)).toBe(0);
    }
  });

  test("cannot read any role but own", async () => {
    expect(await n("employee", "user_roles")).toBe(1);
  });

  test("cannot update own employees row", async () => {
    expect(await as(db, "employee", () => affected(db, "update employees set job_title = 'CEO' where id = $1", [SEED.employee]))).toBe(0);
  });

  test("can update own personal phone, but not a teammate's", async () => {
    const sql = "update employee_personal set personal_phone = '+63 917 000 0000' where employee_id = $1";
    expect(await as(db, "employee", () => affected(db, sql, [SEED.employee]))).toBe(1);
    expect(await as(db, "employee", () => affected(db, sql, [SEED.teammate]))).toBe(0);
  });

  test("cannot select employee_government_ids directly", async () => {
    expect(await n("employee", "employee_government_ids")).toBe(0);
  });

  test("get_government_ids(self) returns masked values", async () => {
    const [ids] = await as(db, "employee", () =>
      rows<{ sss_no: string; tin: string }>(db, "select * from get_government_ids($1)", [SEED.employee]),
    );
    expect(ids.sss_no).toMatch(/^••-••••\d{3}-\d$/);
    expect(ids.tin).toMatch(/^•••-•••-••\d-\d{3}$/);
  });

  test("cannot reveal own full numbers without it being audited", async () => {
    const audit = await as(db, "employee", async () => {
      await db.query("select * from get_government_ids($1, true)", [SEED.employee]);
      await db.exec("set local role service_role");
      return count(db, "select count(*) n from audit_log where action = 'reveal_gov_id'");
    });
    expect(audit).toBe(1);
  });

  test("get_government_ids(outsider) raises", async () => {
    expect(await errorOf(db, "employee", "select * from get_government_ids($1)", [SEED.outsider])).toContain("Not allowed");
  });

  test("cannot change government IDs", async () => {
    expect(await errorOf(db, "employee", SET_IDS, [SEED.employee])).toContain("Not allowed");
  });

  test("cannot read audit_log", async () => {
    expect(await n("employee", "audit_log")).toBe(0);
  });

  test("cannot insert employees", async () => {
    const message = await errorOf(
      db,
      "employee",
      "insert into employees (first_name, last_name, job_title, department_id, work_email) values ('A', 'B', 'C', $1, 'a.b@bituin.test')",
      [SEED.operations],
    );
    expect(message).toMatch(/row-level security/);
  });
});

describe("manager persona", () => {
  test("can read team employment and emergency contacts, including an indirect report", async () => {
    for (const id of [SEED.employee, SEED.teammate, SEED.indirectReport]) {
      expect(await n("manager", "employee_employment", id)).toBe(1);
      expect(await n("manager", "emergency_contacts", id)).toBeGreaterThanOrEqual(1);
    }
  });

  test("cannot read team personal rows", async () => {
    expect(await n("manager", "employee_personal", SEED.employee)).toBe(0);
    expect(await n("manager", "employee_personal", SEED.indirectReport)).toBe(0);
  });

  test("cannot read employment of an outsider or of their own manager", async () => {
    expect(await n("manager", "employee_employment", SEED.outsider)).toBe(0);
    expect(await n("manager", "employee_employment", SEED.managersManager)).toBe(0);
  });

  test("get_government_ids(teammate) raises", async () => {
    expect(await errorOf(db, "manager", "select * from get_government_ids($1)", [SEED.teammate])).toContain("Not allowed");
  });

  test("cannot update team employees", async () => {
    expect(await as(db, "manager", () => affected(db, "update employees set job_title = 'X' where id = $1", [SEED.employee]))).toBe(0);
  });
});

describe("hr persona", () => {
  test("can read every table for any employee", async () => {
    expect(await n("hr", "employee_personal")).toBe(40);
    expect(await n("hr", "employee_employment")).toBe(40);
    expect(await n("hr", "emergency_contacts", SEED.outsider)).toBeGreaterThanOrEqual(1);
    expect(await n("hr", "user_roles")).toBe(3);
    expect(await n("hr", "departments")).toBe(7);
  });

  test("cannot select employee_government_ids directly either", async () => {
    expect(await n("hr", "employee_government_ids")).toBe(0);
  });

  test("get_government_ids(any, reveal true) returns full numbers and writes one audit row", async () => {
    const result = await as(db, "hr", async () => {
      const [ids] = await rows<{ sss_no: string }>(db, "select * from get_government_ids($1, true)", [SEED.outsider]);
      const audit = await count(db, "select count(*) n from audit_log where action = 'reveal_gov_id' and record_id = $1", [
        SEED.outsider,
      ]);
      return { sss: ids.sss_no, audit };
    });
    expect(result.sss).toMatch(/^\d{2}-\d{7}-\d$/);
    expect(result.audit).toBe(1);
  });

  test("can change government IDs through hr_set_government_ids", async () => {
    const sss = await as(db, "hr", async () => {
      await db.query(SET_IDS, [SEED.outsider]);
      const [ids] = await rows<{ sss_no: string }>(db, "select * from get_government_ids($1, true)", [SEED.outsider]);
      return ids.sss_no;
    });
    expect(sss).toBe("34-1234567-8");
  });

  test("can update an employee's job_title", async () => {
    expect(await as(db, "hr", () => affected(db, "update employees set job_title = 'Senior Agent' where id = $1", [SEED.outsider]))).toBe(1);
  });

  test("cannot write audit_log directly", async () => {
    expect(await errorOf(db, "hr", "insert into audit_log (action, table_name) values ('update', 'x')")).toMatch(/row-level security/);
  });
});

describe("signed-out visitors", () => {
  test("cannot call get_government_ids", async () => {
    expect(await errorOf(db, "anon", "select * from get_government_ids($1)", [SEED.employee])).toMatch(/permission denied|Not allowed/);
  });
});
