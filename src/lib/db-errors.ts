import type { ActionResult } from "@/lib/types";

type DbError = { code?: string; message: string; details?: string };
type MappedError = Omit<Extract<ActionResult, { ok: false }>, "ok">;

const DUPLICATE = "Already used by another employee";

// Messages our own SQL functions raise on purpose. They are written for people, so we show them as-is.
const PASS_THROUGH = [/^Demo accounts are locked/, /^Reassign \d+ direct reports?/];

/** Turns a Postgres/Supabase error into something a form can show, without leaking internals. */
export function mapDbError(error: DbError): MappedError {
  const text = `${error.message} ${error.details ?? ""}`;

  if (error.code === "23505") {
    if (text.includes("work_email")) return { fieldErrors: { work_email: DUPLICATE } };
    if (text.includes("employee_no")) return { fieldErrors: { employee_no: DUPLICATE } };
  }
  if (error.code === "23514") return { formError: "Some values aren't allowed" };
  if (error.message.startsWith("Reporting line would create a cycle")) {
    return { fieldErrors: { manager_id: "This would make someone report to their own team" } };
  }
  if (PASS_THROUGH.some((pattern) => pattern.test(error.message))) return { formError: error.message };

  return { formError: "Something went wrong. Please try again." };
}
