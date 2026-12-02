-- TaoHR Module 1: tables, enums and data-integrity rules.
-- Row Level Security is switched on for every table here with NO policies, so nobody but the
-- service role can read anything yet. Policies arrive in 0003_permissions.sql.

-- ─── Enums ────────────────────────────────────────────────────────────────────
create type public.app_role as enum ('employee', 'manager', 'hr_admin');
create type public.employment_type as enum ('regular', 'probationary', 'contractual', 'project_based');
create type public.employee_status as enum ('active', 'inactive');

-- Today's date in Manila. Used by checks so "today" means the Philippines, not the server's UTC.
create function public.manila_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Manila')::date $$;

-- ─── Departments ──────────────────────────────────────────────────────────────
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  head_employee_id uuid,
  created_at timestamptz not null default now()
);
create unique index departments_name_key on public.departments (lower(name));

-- ─── Employees (the directory card: readable by every signed-in user later) ───
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  first_name text not null check (char_length(btrim(first_name)) between 1 and 80),
  middle_name text check (char_length(middle_name) <= 80),
  last_name text not null check (char_length(btrim(last_name)) between 1 and 80),
  preferred_name text check (char_length(preferred_name) <= 80),
  job_title text not null check (char_length(btrim(job_title)) between 1 and 100),
  department_id uuid not null references public.departments (id) on delete restrict,
  manager_id uuid references public.employees (id) on delete set null,
  work_email text not null check (
    char_length(work_email) <= 254 and work_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  work_phone text check (char_length(work_phone) <= 30),
  status public.employee_status not null default 'active',
  is_demo_persona boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employees_not_own_manager check (manager_id is null or manager_id <> id)
);
create unique index employees_work_email_key on public.employees (lower(work_email));
create index employees_manager_id_idx on public.employees (manager_id);
create index employees_department_id_idx on public.employees (department_id);

alter table public.departments
  add constraint departments_head_employee_id_fkey
  foreign key (head_employee_id) references public.employees (id) on delete set null;

-- ─── Employment details (self, their managers, HR) ────────────────────────────
create table public.employee_employment (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  employee_no text not null unique check (char_length(btrim(employee_no)) between 1 and 20),
  employment_type public.employment_type not null,
  hire_date date not null check (hire_date <= public.manila_today()),
  separation_date date,
  constraint employee_employment_separation_after_hire check (separation_date is null or separation_date >= hire_date)
);

-- ─── Personal details (self, HR) ──────────────────────────────────────────────
create table public.employee_personal (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  birth_date date not null check (birth_date <= public.manila_today() - interval '18 years'),
  sex text check (sex in ('female', 'male')),
  civil_status text check (civil_status in ('single', 'married', 'widowed', 'separated')),
  personal_email text check (
    char_length(personal_email) <= 254 and personal_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  personal_phone text check (char_length(personal_phone) <= 30),
  address_line text check (char_length(address_line) <= 200),
  city text check (char_length(city) <= 80),
  province text check (char_length(province) <= 80),
  postal_code text check (char_length(postal_code) <= 10)
);

-- ─── Government IDs (never read directly; see get_government_ids in 0003) ─────
create table public.employee_government_ids (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  sss_no text not null check (sss_no ~ '^\d{2}-\d{7}-\d$'),
  philhealth_no text not null check (philhealth_no ~ '^\d{2}-\d{9}-\d$'),
  pagibig_no text not null check (pagibig_no ~ '^\d{4}-\d{4}-\d{4}$'),
  tin text not null check (tin ~ '^\d{3}-\d{3}-\d{3}-\d{3}$')
);

-- ─── Emergency contacts (self, their managers, HR) ────────────────────────────
create table public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  relationship text not null check (char_length(btrim(relationship)) between 1 and 40),
  phone text not null check (char_length(btrim(phone)) between 1 and 30),
  created_at timestamptz not null default now()
);
create index emergency_contacts_employee_id_idx on public.emergency_contacts (employee_id);

-- ─── Roles (one per login) ────────────────────────────────────────────────────
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'employee'
);

-- ─── Audit log (filled by triggers in 0004) ───────────────────────────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid,
  action text not null check (action in ('insert', 'update', 'delete', 'reveal_gov_id')),
  table_name text not null,
  record_id uuid,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created_at_idx on public.audit_log (created_at desc);

-- ─── Triggers ─────────────────────────────────────────────────────────────────
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger employees_set_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

-- Stops anyone becoming their own (indirect) manager.
create function public.prevent_manager_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  creates_cycle boolean;
begin
  if new.manager_id is null or current_setting('taohr.resetting', true) = 'on' then
    return new;
  end if;

  -- Walk up from the proposed manager. If we reach this employee, it's a cycle.
  -- UNION (not UNION ALL) drops repeats, so the walk ends even on bad data.
  with recursive chain (id) as (
    select new.manager_id
    union
    select e.manager_id
    from public.employees e
    join chain c on e.id = c.id
    where e.manager_id is not null
  )
  select exists (select 1 from chain where id = new.id) into creates_cycle;

  if creates_cycle then
    raise exception 'Reporting line would create a cycle';
  end if;
  return new;
end;
$$;

create trigger employees_prevent_manager_cycle
  before insert or update of manager_id on public.employees
  for each row execute function public.prevent_manager_cycle();

-- ─── Row Level Security: on everywhere, no policies yet ───────────────────────
alter table public.departments enable row level security;
alter table public.employees enable row level security;
alter table public.employee_employment enable row level security;
alter table public.employee_personal enable row level security;
alter table public.employee_government_ids enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_log enable row level security;
