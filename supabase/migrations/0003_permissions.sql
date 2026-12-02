-- TaoHR Module 1: who can see and change what (design spec §7.3).
-- Row Level Security is the source of truth. The app may hide things too, but never relies on that.

-- ─── Helper functions ─────────────────────────────────────────────────────────
-- All are security definer so policies can call them without recursing into RLS.

-- The employees.id of the signed-in user, or null.
create function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$ select id from public.employees where user_id = auth.uid() $$;

-- The signed-in user's role. (Named so it doesn't clash with SQL's own current_role.)
create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$ select role from public.user_roles where user_id = auth.uid() $$;

create function public.is_hr_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(public.current_app_role() = 'hr_admin', false) $$;

-- True when the caller is a manager (or HR admin) somewhere above `target` in the reporting line.
create function public.is_in_my_team(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive chain (id) as (
    select manager_id from public.employees where id = target
    union
    select e.manager_id
    from public.employees e
    join chain c on e.id = c.id
    where e.manager_id is not null
  )
  select coalesce(public.current_app_role() in ('manager', 'hr_admin'), false)
     and exists (select 1 from chain where id = public.current_employee_id())
$$;

-- Hide every digit except the last four. Dashes stay so the format is still recognisable.
create function public.mask_digits(value text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  total int := char_length(regexp_replace(value, '\D', '', 'g'));
  seen int := 0;
  ch text;
  result text := '';
begin
  foreach ch in array regexp_split_to_array(value, '') loop
    if ch ~ '\d' then
      seen := seen + 1;
      result := result || case when seen <= total - 4 then '•' else ch end;
    else
      result := result || ch;
    end if;
  end loop;
  return result;
end;
$$;

-- The only way to read government IDs. Self or HR only. Masked unless `reveal`,
-- and every reveal is written to the audit log.
create function public.get_government_ids(target uuid, reveal boolean default false)
returns table (employee_id uuid, sss_no text, philhealth_no text, pagibig_no text, tin text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not (target = public.current_employee_id() or public.is_hr_admin()) then
    raise exception 'Not allowed';
  end if;

  if reveal then
    insert into public.audit_log (actor_user_id, action, table_name, record_id)
    values (auth.uid(), 'reveal_gov_id', 'employee_government_ids', target);

    return query
      select g.employee_id, g.sss_no, g.philhealth_no, g.pagibig_no, g.tin
      from public.employee_government_ids g
      where g.employee_id = target;
  else
    return query
      select g.employee_id,
             public.mask_digits(g.sss_no),
             public.mask_digits(g.philhealth_no),
             public.mask_digits(g.pagibig_no),
             public.mask_digits(g.tin)
      from public.employee_government_ids g
      where g.employee_id = target;
  end if;
end;
$$;

revoke execute on function public.get_government_ids(uuid, boolean) from public, anon;
grant execute on function public.get_government_ids(uuid, boolean) to authenticated, service_role;

-- ─── departments ──────────────────────────────────────────────────────────────
create policy departments_select on public.departments
  for select to authenticated using (true);
create policy departments_insert on public.departments
  for insert to authenticated with check (public.is_hr_admin());
create policy departments_update on public.departments
  for update to authenticated using (public.is_hr_admin()) with check (public.is_hr_admin());
create policy departments_delete on public.departments
  for delete to authenticated using (public.is_hr_admin());

-- ─── employees (the directory card) ───────────────────────────────────────────
create policy employees_select on public.employees
  for select to authenticated using (true);
create policy employees_insert on public.employees
  for insert to authenticated with check (public.is_hr_admin());
create policy employees_update on public.employees
  for update to authenticated using (public.is_hr_admin()) with check (public.is_hr_admin());
create policy employees_delete on public.employees
  for delete to authenticated using (public.is_hr_admin());

-- ─── employee_employment: self, their managers, HR; written by HR ─────────────
create policy employment_select on public.employee_employment
  for select to authenticated using (
    employee_id = public.current_employee_id()
    or public.is_in_my_team(employee_id)
    or public.is_hr_admin()
  );
create policy employment_insert on public.employee_employment
  for insert to authenticated with check (public.is_hr_admin());
create policy employment_update on public.employee_employment
  for update to authenticated using (public.is_hr_admin()) with check (public.is_hr_admin());
create policy employment_delete on public.employee_employment
  for delete to authenticated using (public.is_hr_admin());

-- ─── employee_personal: self and HR ───────────────────────────────────────────
create policy personal_select on public.employee_personal
  for select to authenticated using (
    employee_id = public.current_employee_id() or public.is_hr_admin()
  );
create policy personal_update on public.employee_personal
  for update to authenticated
  using (employee_id = public.current_employee_id() or public.is_hr_admin())
  with check (employee_id = public.current_employee_id() or public.is_hr_admin());
create policy personal_insert on public.employee_personal
  for insert to authenticated with check (public.is_hr_admin());
create policy personal_delete on public.employee_personal
  for delete to authenticated using (public.is_hr_admin());

-- ─── employee_government_ids: NO select policy; read only via get_government_ids ─
-- Postgres applies SELECT policies to the rows an UPDATE finds, so HR writes go through
-- hr_set_government_ids below instead of a plain UPDATE.
create policy government_ids_insert on public.employee_government_ids
  for insert to authenticated with check (public.is_hr_admin());

create function public.hr_set_government_ids(
  target uuid, sss text, philhealth text, pagibig text, tin_no text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_hr_admin() then
    raise exception 'Not allowed';
  end if;
  update public.employee_government_ids
  set sss_no = sss, philhealth_no = philhealth, pagibig_no = pagibig, tin = tin_no
  where employee_id = target;
  if not found then
    raise exception 'Employee not found';
  end if;
end;
$$;

revoke execute on function public.hr_set_government_ids(uuid, text, text, text, text) from public, anon;
grant execute on function public.hr_set_government_ids(uuid, text, text, text, text) to authenticated, service_role;

-- ─── emergency_contacts: read by self, their managers, HR; written by self or HR ─
create policy contacts_select on public.emergency_contacts
  for select to authenticated using (
    employee_id = public.current_employee_id()
    or public.is_in_my_team(employee_id)
    or public.is_hr_admin()
  );
create policy contacts_insert on public.emergency_contacts
  for insert to authenticated with check (
    employee_id = public.current_employee_id() or public.is_hr_admin()
  );
create policy contacts_update on public.emergency_contacts
  for update to authenticated
  using (employee_id = public.current_employee_id() or public.is_hr_admin())
  with check (employee_id = public.current_employee_id() or public.is_hr_admin());
create policy contacts_delete on public.emergency_contacts
  for delete to authenticated using (
    employee_id = public.current_employee_id() or public.is_hr_admin()
  );

-- ─── user_roles: own row or HR; written by HR ─────────────────────────────────
create policy roles_select on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_hr_admin());
create policy roles_insert on public.user_roles
  for insert to authenticated with check (public.is_hr_admin());
create policy roles_update on public.user_roles
  for update to authenticated using (public.is_hr_admin()) with check (public.is_hr_admin());
create policy roles_delete on public.user_roles
  for delete to authenticated using (public.is_hr_admin());

-- ─── audit_log: HR reads; nobody writes directly (triggers and functions do) ──
create policy audit_select on public.audit_log
  for select to authenticated using (public.is_hr_admin());
