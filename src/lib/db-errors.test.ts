import { describe, expect, test } from "vitest";
import { mapDbError } from "./db-errors";

describe("mapDbError", () => {
  test("duplicate work email becomes a field error", () => {
    expect(
      mapDbError({ code: "23505", message: 'duplicate key value violates unique constraint "employees_work_email_key"' }),
    ).toEqual({ fieldErrors: { work_email: "Already used by another employee" } });
  });

  test("duplicate employee number becomes a field error", () => {
    expect(
      mapDbError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "employee_employment_employee_no_key"',
      }),
    ).toEqual({ fieldErrors: { employee_no: "Already used by another employee" } });
  });

  test("check constraint failure becomes a form error", () => {
    expect(mapDbError({ code: "23514", message: 'new row violates check constraint "x"' })).toEqual({
      formError: "Some values aren't allowed",
    });
  });

  test("locked demo account message is passed through", () => {
    const message = "Demo accounts are locked so the demo keeps working.";
    expect(mapDbError({ code: "P0001", message })).toEqual({ formError: message });
  });

  test("reassign-reports message is passed through", () => {
    const message = "Reassign 3 direct reports before deactivating";
    expect(mapDbError({ code: "P0001", message })).toEqual({ formError: message });
  });

  test("reporting cycle becomes a manager field error", () => {
    expect(mapDbError({ code: "P0001", message: "Reporting line would create a cycle" })).toEqual({
      fieldErrors: { manager_id: "This would make someone report to their own team" },
    });
  });

  test("anything else gets a generic message", () => {
    expect(mapDbError({ code: "XX000", message: "internal error: secret details" })).toEqual({
      formError: "Something went wrong. Please try again.",
    });
  });
});
