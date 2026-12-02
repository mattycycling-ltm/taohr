export type FieldChange = { field: string; before: string; after: string };
type Changes = { old?: Record<string, unknown>; new?: Record<string, unknown> } | null;

const LABELS: Record<string, string> = {
  manager_id: "Manager",
  department_id: "Department",
  head_employee_id: "Department head",
  sss_no: "SSS number",
  philhealth_no: "PhilHealth number",
  pagibig_no: "Pag-IBIG number",
  tin: "TIN",
  employee_no: "Employee number",
};

/** `postal_code` → "Postal code", unless there's a nicer label above. */
function label(column: string): string {
  if (LABELS[column]) return LABELS[column];
  const words = column.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Readable before → after rows for one audit log entry. */
export function formatChanges(_action: string, changes: Changes): FieldChange[] {
  if (!changes) return [];
  const columns = new Set([...Object.keys(changes.old ?? {}), ...Object.keys(changes.new ?? {})]);
  return [...columns].map((column) => ({
    field: label(column),
    before: show(changes.old?.[column]),
    after: show(changes.new?.[column]),
  }));
}
