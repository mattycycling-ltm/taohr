import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";
import { as, count, createDatabase, errorOf, rows, SEED } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createDatabase();
});

const asService = <T>(fn: () => Promise<T>) => as(db, "service", fn);

describe("seed", () => {
  test("40 employees across 7 departments, each department with a head", async () => {
    await asService(async () => {
      expect(await count(db, "select count(*) n from employees")).toBe(40);
      expect(await count(db, "select count(*) n from departments")).toBe(7);
      expect(await count(db, "select count(*) n from departments where head_employee_id is null")).toBe(0);
      expect(await count(db, "select count(*) n from employees where status = 'inactive'")).toBeGreaterThanOrEqual(1);
    });
  });

  test("persona reporting shape", async () => {
    await asService(async () => {
      const [emp] = await rows(db, "select manager_id from employees where id = $1", [SEED.employee]);
      expect(emp.manager_id).toBe(SEED.manager);
      expect(await count(db, "select count(*) n from employees where manager_id = $1", [SEED.manager])).toBeGreaterThanOrEqual(3);
      expect(
        await count(
          db,
          "select count(*) n from employees e join employees m on e.manager_id = m.id where m.manager_id = $1",
          [SEED.manager],
        ),
      ).toBeGreaterThanOrEqual(1);
    });
  });

  test("three personas are linked to logins with the right roles", async () => {
    const roles = await asService(() =>
      rows(db, "select u.email, r.role from user_roles r join auth.users u on u.id = r.user_id order by u.email"),
    );
    expect(roles).toEqual([
      { email: "employee@taohr.test", role: "employee" },
      { email: "hr@taohr.test", role: "hr_admin" },
      { email: "manager@taohr.test", role: "manager" },
    ]);
    expect(await asService(() => count(db, "select count(*) n from employees where is_demo_persona and user_id is not null"))).toBe(3);
  });

  test("every employee has employment, personal, government ID and emergency contact rows", async () => {
    await asService(async () => {
      for (const table of ["employee_employment", "employee_personal", "employee_government_ids", "emergency_contacts"]) {
        const missing = await count(
          db,
          `select count(*) n from employees e where not exists (select 1 from ${table} x where x.employee_id = e.id)`,
        );
        expect(missing, table).toBe(0);
      }
    });
  });

  test("reset is deterministic", async () => {
    const linked = "select id from employees where user_id = (select id from auth.users where email = 'employee@taohr.test')";
    const [before, after] = await asService(async () => {
      const [a] = await rows<{ id: string }>(db, linked);
      await db.exec("select reset_demo()");
      const [b] = await rows<{ id: string }>(db, linked);
      return [a.id, b.id];
    });
    expect(before).toBe(SEED.employee);
    expect(after).toBe(before);
  });
});

describe("integrity rules", () => {
  const fails = (sql: string, params: unknown[] = []) => errorOf(db, "service", sql, params);

  test("rejects invalid SSS format", async () => {
    expect(await fails("update employee_government_ids set sss_no = '123' where employee_id = $1", [SEED.outsider])).toMatch(/^23514/);
  });

  test("rejects separation before hire", async () => {
    expect(await fails("update employee_employment set separation_date = hire_date - 1 where employee_id = $1", [SEED.outsider])).toMatch(/^23514/);
  });

  test("rejects hire date in the future", async () => {
    expect(await fails("update employee_employment set hire_date = current_date + 30 where employee_id = $1", [SEED.outsider])).toMatch(/^23514/);
  });

  test("rejects employee under 18", async () => {
    expect(
      await fails("update employee_personal set birth_date = current_date - interval '10 years' where employee_id = $1", [SEED.outsider]),
    ).toMatch(/^23514/);
  });

  test("rejects self as manager", async () => {
    expect(await fails("update employees set manager_id = id where id = $1", [SEED.outsider])).toMatch(/23514|cycle/);
  });

  test("rejects reporting cycle", async () => {
    expect(await fails("update employees set manager_id = $2 where id = $1", [SEED.ceo, SEED.outsider])).toContain(
      "Reporting line would create a cycle",
    );
  });

  test("rejects duplicate work email, ignoring case", async () => {
    expect(
      await fails("update employees set work_email = upper((select work_email from employees where id = $2)) where id = $1", [
        SEED.outsider,
        SEED.leaf,
      ]),
    ).toMatch(/^23505/);
  });

  test("rejects a malformed work email", async () => {
    expect(await fails("update employees set work_email = 'not-an-email' where id = $1", [SEED.outsider])).toMatch(/^23514/);
  });
});

describe("signed-out visitors", () => {
  test("read nothing", async () => {
    await as(db, "anon", async () => {
      expect(await count(db, "select count(*) n from employees")).toBe(0);
      expect(await count(db, "select count(*) n from departments")).toBe(0);
    });
  });
});
