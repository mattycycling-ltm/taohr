-- TaoHR Module 1: the audit trail, locks on the demo accounts, and the HR functions that
-- write to several tables at once.

-- ─── Audit trail ──────────────────────────────────────────────────────────────
-- One row in audit_log for every insert, update or delete on HR data.
-- `changes` holds only the columns that changed: {"old": {...}, "new": {...}}.
-- (insert: "new" only; delete: "old" only). Government ID numbers are never copied into the log.
-- The trigger argument names the column that identifies the record (id / employee_id / user_id).
create function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  id_column text := tg_argv[0];
  old_row jsonb;
  new_row jsonb;
  old_changes jsonb;
  new_changes jsonb;
  changes jsonb;
begin
  if current_setting('taohr.resetting', true) = 'on' then
    return null;
  end if;

  -- OLD doesn't exist on insert and NEW doesn't exist on delete, so only touch what's there.
  if tg_op <> 'INSERT' then old_row := to_jsonb(old) - 'updated_at'; end if;
  if tg_op <> 'DELETE' then new_row := to_jsonb(new) - 'updated_at'; end if;

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, old_row -> n.key), '{}'::jsonb),
           coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
      into old_changes, new_changes
    from jsonb_each(new_row) as n
    where n.value is distinct from old_row -> n.key;

    if new_changes = '{}'::jsonb then
      return null; -- nothing actually changed
    end if;
  elsif tg_op = 'INSERT' then
    new_changes := jsonb_strip_nulls(new_row);
  else
    old_changes := jsonb_strip_nulls(old_row);
  end if;

  if tg_table_name = 'employee_government_ids' then
    old_changes := public.hide_audit_values(old_changes);
    new_changes := public.hide_audit_values(new_changes);
  end if;

  changes := case tg_op
    when 'INSERT' then jsonb_build_object('new', new_changes)
    when 'DELETE' then jsonb_build_object('old', old_changes)
    else jsonb_build_object('old', old_changes, 'new', new_changes)
  end;

  insert into public.audit_log (actor_user_id, action, table_name, record_id, changes)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    (coalesce(new_row, old_row) ->> id_column)::uuid,
    changes
  );
  return null;
end;
$$;

-- Replaces every value except employee_id with "(changed)".
create function public.hide_audit_values(doc jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when doc is null then null else (
    select coalesce(
      jsonb_object_agg(key, case when key = 'employee_id' then value else '"(changed)"'::jsonb end),
      '{}'::jsonb
    )
    from jsonb_each(doc)
  ) end
$$;

create trigger employees_audit after insert or update or delete on public.employees
  for each row execute function public.audit_row_change('id');
create trigger employee_employment_audit after insert or update or delete on public.employee_employment
  for each row execute function public.audit_row_change('employee_id');
create trigger employee_personal_audit after insert or update or delete on public.employee_personal
  for each row execute function public.audit_row_change('employee_id');
create trigger employee_government_ids_audit after insert or update or delete on public.employee_government_ids
  for each row execute function public.audit_row_change('employee_id');
create trigger emergency_contacts_audit after insert or update or delete on public.emergency_contacts
  for each row execute function public.audit_row_change('id');
create trigger departments_audit after insert or update or delete on public.departments
  for each row execute function public.audit_row_change('id');
create trigger user_roles_audit after insert or update or delete on public.user_roles
  for each row execute function public.audit_row_change('user_id');

-- ─── Demo account locks ───────────────────────────────────────────────────────
-- Visitors sign in as three demo people. Anyone playing HR could otherwise deactivate them or
-- change their role and break the demo for the next visitor. Cosmetic edits stay allowed.
create function public.guard_demo_personas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  locked constant text := 'Demo accounts are locked so the demo keeps working.';
  is_persona boolean;
begin
  if current_setting('taohr.resetting', true) = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'employees' then
    is_persona := old.is_demo_persona;
  elsif tg_table_name = 'user_roles' then
    is_persona := exists (
      select 1 from public.employees e where e.user_id = old.user_id and e.is_demo_persona
    );
  else -- employee_employment
    is_persona := exists (
      select 1 from public.employees e where e.id = old.employee_id and e.is_demo_persona
    );
  end if;

  if not is_persona then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception '%', locked;
  end if;

  -- One branch per table: each row type only has its own columns.
  if tg_table_name = 'employees' then
    if new.status is distinct from old.status
       or new.department_id is distinct from old.department_id
       or new.manager_id is distinct from old.manager_id
       or new.is_demo_persona is distinct from old.is_demo_persona
       or new.user_id is distinct from old.user_id then
      raise exception '%', locked;
    end if;
  elsif tg_table_name = 'user_roles' then
    if new.role is distinct from old.role or new.user_id is distinct from old.user_id then
      raise exception '%', locked;
    end if;
  else
    if new.separation_date is not null then
      raise exception '%', locked;
    end if;
  end if;

  return new;
end;
$$;

create trigger employees_guard_demo before update or delete on public.employees
  for each row execute function public.guard_demo_personas();
create trigger user_roles_guard_demo before update or delete on public.user_roles
  for each row execute function public.guard_demo_personas();
create trigger employee_employment_guard_demo before update or delete on public.employee_employment
  for each row execute function public.guard_demo_personas();

-- ─── HR: add an employee in one transaction ───────────────────────────────────
-- A function call is a single transaction, so if any insert fails (say, a bad TIN) nothing is saved.
-- Runs with the caller's own permissions (security invoker), so RLS still applies.
-- `payload` has the same shape as createEmployeeSchema in src/lib/validation/employee.ts.
create function public.hr_create_employee(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  emp jsonb := payload -> 'employee';
  job jsonb := payload -> 'employment';
  per jsonb := payload -> 'personal';
  ids jsonb := payload -> 'government_ids';
  contacts jsonb := coalesce(payload -> 'emergency_contacts', '[]'::jsonb);
  new_id uuid;
begin
  if not public.is_hr_admin() then
    raise exception 'Not allowed';
  end if;
  if jsonb_array_length(contacts) > 5 then
    raise exception 'At most 5 emergency contacts';
  end if;

  insert into public.employees (
    first_name, middle_name, last_name, preferred_name, job_title,
    department_id, manager_id, work_email, work_phone
  ) values (
    emp ->> 'first_name',
    nullif(emp ->> 'middle_name', ''),
    emp ->> 'last_name',
    nullif(emp ->> 'preferred_name', ''),
    emp ->> 'job_title',
    (emp ->> 'department_id')::uuid,
    nullif(emp ->> 'manager_id', '')::uuid,
    emp ->> 'work_email',
    nullif(emp ->> 'work_phone', '')
  )
  returning id into new_id;

  insert into public.employee_employment (employee_id, employee_no, employment_type, hire_date, separation_date)
  values (
    new_id,
    job ->> 'employee_no',
    (job ->> 'employment_type')::public.employment_type,
    (job ->> 'hire_date')::date,
    nullif(job ->> 'separation_date', '')::date
  );

  insert into public.employee_personal (
    employee_id, birth_date, sex, civil_status, personal_email, personal_phone,
    address_line, city, province, postal_code
  ) values (
    new_id,
    (per ->> 'birth_date')::date,
    nullif(per ->> 'sex', ''),
    nullif(per ->> 'civil_status', ''),
    nullif(per ->> 'personal_email', ''),
    nullif(per ->> 'personal_phone', ''),
    nullif(per ->> 'address_line', ''),
    nullif(per ->> 'city', ''),
    nullif(per ->> 'province', ''),
    nullif(per ->> 'postal_code', '')
  );

  insert into public.employee_government_ids (employee_id, sss_no, philhealth_no, pagibig_no, tin)
  values (new_id, ids ->> 'sss_no', ids ->> 'philhealth_no', ids ->> 'pagibig_no', ids ->> 'tin');

  insert into public.emergency_contacts (employee_id, name, relationship, phone)
  select new_id, c ->> 'name', c ->> 'relationship', c ->> 'phone'
  from jsonb_array_elements(contacts) as c;

  return new_id;
end;
$$;

revoke execute on function public.hr_create_employee(jsonb) from public, anon;
grant execute on function public.hr_create_employee(jsonb) to authenticated, service_role;

-- ─── HR: deactivate an employee ───────────────────────────────────────────────
-- Refuses while people still report to them, so nobody is left without a manager.
create function public.hr_deactivate_employee(target uuid, separation date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  reports int;
begin
  if not public.is_hr_admin() then
    raise exception 'Not allowed';
  end if;

  select count(*) into reports
  from public.employees
  where manager_id = target and status = 'active';

  if reports > 0 then
    raise exception 'Reassign % direct report% before deactivating',
      reports, case when reports = 1 then '' else 's' end;
  end if;

  update public.employees set status = 'inactive' where id = target;
  if not found then
    raise exception 'Employee not found';
  end if;
  update public.employee_employment set separation_date = separation where employee_id = target;
end;
$$;

revoke execute on function public.hr_deactivate_employee(uuid, date) from public, anon;
grant execute on function public.hr_deactivate_employee(uuid, date) to authenticated, service_role;

-- ─── Let HR press "Reset demo" ────────────────────────────────────────────────
-- The seeding code from 0002 keeps its body but gets a new name that only the service role may
-- call. reset_demo() becomes a small gatekeeper in front of it: the service role (the hourly
-- job) and HR admins get through, everyone else is refused.
alter function public.reset_demo() rename to reset_demo_seed;

create function public.reset_demo()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
       coalesce(auth.jwt() ->> 'role', '') = 'service_role'
    or current_setting('role', true) = 'service_role'
    or public.is_hr_admin()
  ) then
    raise exception 'Not allowed';
  end if;
  perform public.reset_demo_seed();
end;
$$;

revoke execute on function public.reset_demo() from public, anon;
grant execute on function public.reset_demo() to authenticated, service_role;
