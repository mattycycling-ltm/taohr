import { describe, expect, test } from "vitest";
import {
  createEmployeeSchema,
  emergencyContactSchema,
  employeeCoreSchema,
  employmentSchema,
  governmentIdsSchema,
  personalSchema,
} from "./employee";

const DEPT = "3f1c2a7e-5b8d-4c1a-9e2f-0a1b2c3d4e5f";

const validIds = {
  sss_no: "34-1234567-8",
  philhealth_no: "12-345678901-2",
  pagibig_no: "1234-5678-9012",
  tin: "123-456-789-000",
};

const validCore = {
  first_name: "Ana",
  last_name: "Cruz",
  job_title: "Customer Service Representative",
  department_id: DEPT,
  manager_id: null,
  work_email: "ana.cruz@bituin.test",
};

const validEmployment = { employee_no: "BCS-0042", employment_type: "regular", hire_date: "2023-04-17" };

const validPersonal = { birth_date: "1996-08-09", civil_status: "single", city: "Pasig City" };

const validContact = { name: "Rosa Cruz", relationship: "Mother", phone: "+63 917 555 0142" };

function issuePaths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((i) => i.path.join(".")) ?? [];
}

describe("governmentIdsSchema", () => {
  test("accepts valid IDs", () => {
    expect(governmentIdsSchema.safeParse(validIds).success).toBe(true);
  });
  test("accepts valid SSS", () => {
    expect(governmentIdsSchema.shape.sss_no.safeParse("34-1234567-8").success).toBe(true);
  });
  test("rejects SSS without dashes", () => {
    expect(governmentIdsSchema.shape.sss_no.safeParse("3412345678").success).toBe(false);
  });
  test("accepts valid PhilHealth", () => {
    expect(governmentIdsSchema.shape.philhealth_no.safeParse("12-345678901-2").success).toBe(true);
  });
  test("rejects PhilHealth without dashes", () => {
    expect(governmentIdsSchema.shape.philhealth_no.safeParse("123456789012").success).toBe(false);
  });
  test("accepts valid Pag-IBIG", () => {
    expect(governmentIdsSchema.shape.pagibig_no.safeParse("1234-5678-9012").success).toBe(true);
  });
  test("rejects Pag-IBIG without dashes", () => {
    expect(governmentIdsSchema.shape.pagibig_no.safeParse("123456789012").success).toBe(false);
  });
  test("accepts valid TIN", () => {
    expect(governmentIdsSchema.shape.tin.safeParse("123-456-789-000").success).toBe(true);
  });
  test("rejects TIN without dashes", () => {
    expect(governmentIdsSchema.shape.tin.safeParse("123456789000").success).toBe(false);
  });
  test("trims surrounding spaces before checking", () => {
    expect(governmentIdsSchema.shape.tin.safeParse(" 123-456-789-000 ").success).toBe(true);
  });
});

describe("employeeCoreSchema", () => {
  test("accepts a valid employee", () => {
    expect(employeeCoreSchema.safeParse(validCore).success).toBe(true);
  });
  test("rejects name over 80 chars", () => {
    const r = employeeCoreSchema.safeParse({ ...validCore, first_name: "A".repeat(81) });
    expect(issuePaths(r)).toContain("first_name");
  });
  test("rejects a blank last name", () => {
    const r = employeeCoreSchema.safeParse({ ...validCore, last_name: "   " });
    expect(issuePaths(r)).toContain("last_name");
  });
  test("rejects an invalid work email", () => {
    const r = employeeCoreSchema.safeParse({ ...validCore, work_email: "ana@" });
    expect(issuePaths(r)).toContain("work_email");
  });
  test("turns empty optional fields into undefined", () => {
    const r = employeeCoreSchema.parse({ ...validCore, middle_name: "", work_phone: "" });
    expect(r.middle_name).toBeUndefined();
    expect(r.work_phone).toBeUndefined();
  });
});

describe("employmentSchema", () => {
  test("accepts valid employment", () => {
    expect(employmentSchema.safeParse(validEmployment).success).toBe(true);
  });
  test("rejects future hire date", () => {
    const r = employmentSchema.safeParse({ ...validEmployment, hire_date: "2999-01-01" });
    expect(issuePaths(r)).toContain("hire_date");
  });
  test("rejects separation before hire", () => {
    const r = employmentSchema.safeParse({ ...validEmployment, separation_date: "2023-01-01" });
    expect(issuePaths(r)).toContain("separation_date");
  });
  test("rejects a malformed date", () => {
    const r = employmentSchema.safeParse({ ...validEmployment, hire_date: "17/04/2023" });
    expect(issuePaths(r)).toContain("hire_date");
  });
  test("rejects an unknown employment type", () => {
    const r = employmentSchema.safeParse({ ...validEmployment, employment_type: "intern" });
    expect(issuePaths(r)).toContain("employment_type");
  });
});

describe("personalSchema", () => {
  test("accepts valid personal details", () => {
    expect(personalSchema.safeParse(validPersonal).success).toBe(true);
  });
  test("rejects birth date under 18", () => {
    const tenYearsAgo = `${new Date().getUTCFullYear() - 10}-06-15`;
    const r = personalSchema.safeParse({ ...validPersonal, birth_date: tenYearsAgo });
    expect(issuePaths(r)).toContain("birth_date");
  });
  test("rejects address over 200 chars", () => {
    const r = personalSchema.safeParse({ ...validPersonal, address_line: "x".repeat(201) });
    expect(issuePaths(r)).toContain("address_line");
  });
});

describe("emergencyContactSchema", () => {
  test("accepts a valid contact", () => {
    expect(emergencyContactSchema.safeParse(validContact).success).toBe(true);
  });
  test("rejects phone over 30 chars", () => {
    const r = emergencyContactSchema.safeParse({ ...validContact, phone: "1".repeat(31) });
    expect(issuePaths(r)).toContain("phone");
  });
});

describe("createEmployeeSchema", () => {
  test("accepts the full hr_create_employee payload", () => {
    const r = createEmployeeSchema.safeParse({
      employee: validCore,
      employment: validEmployment,
      personal: validPersonal,
      government_ids: validIds,
      emergency_contacts: [validContact],
    });
    expect(r.success).toBe(true);
  });
  test("reports nested paths so forms can show the right field", () => {
    const r = createEmployeeSchema.safeParse({
      employee: validCore,
      employment: validEmployment,
      personal: validPersonal,
      government_ids: { ...validIds, sss_no: "123" },
      emergency_contacts: [],
    });
    expect(issuePaths(r)).toContain("government_ids.sss_no");
  });
});
