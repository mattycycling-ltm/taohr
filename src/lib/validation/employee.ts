import { z } from "zod";
import { todayInManila, yearsBefore } from "@/lib/dates";
import { EMPLOYMENT_TYPES } from "@/lib/types";

// Limits match the database constraints (see the design doc's Global Constraints).
const LIMITS = { name: 80, jobTitle: 100, email: 254, phone: 30, address: 200, place: 80, relationship: 40 } as const;

const requiredText = (max: number, label: string) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`);

/** Optional form text: blank becomes undefined so it is stored as NULL. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

const isoDate = (label: string) => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a valid date`);

const governmentId = (pattern: RegExp, format: string, label: string) =>
  z.string().trim().regex(pattern, `${label} must look like ${format}`);

export const governmentIdsSchema = z.object({
  sss_no: governmentId(/^\d{2}-\d{7}-\d$/, "00-0000000-0", "SSS number"),
  philhealth_no: governmentId(/^\d{2}-\d{9}-\d$/, "00-000000000-0", "PhilHealth number"),
  pagibig_no: governmentId(/^\d{4}-\d{4}-\d{4}$/, "0000-0000-0000", "Pag-IBIG number"),
  tin: governmentId(/^\d{3}-\d{3}-\d{3}-\d{3}$/, "000-000-000-000", "TIN"),
});

export const employeeCoreSchema = z.object({
  first_name: requiredText(LIMITS.name, "First name"),
  middle_name: optionalText(LIMITS.name, "Middle name"),
  last_name: requiredText(LIMITS.name, "Last name"),
  preferred_name: optionalText(LIMITS.name, "Preferred name"),
  job_title: requiredText(LIMITS.jobTitle, "Job title"),
  department_id: z.uuid("Choose a department"),
  manager_id: z.uuid().nullable(),
  work_email: z.email("Enter a valid email").max(LIMITS.email),
  work_phone: optionalText(LIMITS.phone, "Work phone"),
});

export const employmentSchema = z
  .object({
    employee_no: requiredText(20, "Employee number"),
    employment_type: z.enum(EMPLOYMENT_TYPES, "Choose an employment type"),
    hire_date: isoDate("Hire date"),
    separation_date: isoDate("Separation date").optional().or(z.literal("").transform(() => undefined)),
  })
  .superRefine((value, ctx) => {
    if (value.hire_date > todayInManila()) {
      ctx.addIssue({ code: "custom", path: ["hire_date"], message: "Hire date can't be in the future" });
    }
    if (value.separation_date && value.separation_date < value.hire_date) {
      ctx.addIssue({
        code: "custom",
        path: ["separation_date"],
        message: "Separation date can't be before the hire date",
      });
    }
  });

export const personalSchema = z.object({
  birth_date: isoDate("Birth date").refine(
    (d) => d <= yearsBefore(todayInManila(), 18),
    "Employees must be at least 18 years old",
  ),
  sex: z.enum(["female", "male"]).optional(),
  civil_status: z.enum(["single", "married", "widowed", "separated"]).optional(),
  personal_email: z.email("Enter a valid email").max(LIMITS.email).optional().or(z.literal("").transform(() => undefined)),
  personal_phone: optionalText(LIMITS.phone, "Personal phone"),
  address_line: optionalText(LIMITS.address, "Address"),
  city: optionalText(LIMITS.place, "City"),
  province: optionalText(LIMITS.place, "Province"),
  postal_code: optionalText(10, "Postal code"),
});

export const emergencyContactSchema = z.object({
  name: requiredText(LIMITS.name, "Name"),
  relationship: requiredText(LIMITS.relationship, "Relationship"),
  phone: requiredText(LIMITS.phone, "Phone"),
});

/** Same shape as the `payload` argument of the `hr_create_employee` SQL function. */
export const createEmployeeSchema = z.object({
  employee: employeeCoreSchema,
  employment: employmentSchema,
  personal: personalSchema,
  government_ids: governmentIdsSchema,
  emergency_contacts: z.array(emergencyContactSchema).max(5),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
