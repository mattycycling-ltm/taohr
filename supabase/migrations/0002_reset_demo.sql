-- reset_demo(): wipes all TaoHR data and re-seeds Bituin Contact Solutions, Inc.
-- (a fictional BPO in Ortigas, Pasig City). Every person and phone number here is made up.
--
-- Seeded rows use FIXED ids, so profile links and logged-in sessions keep working across resets:
--   departments  d0000000-0000-4000-8000-00000000000<1..7>
--   employees    e0000000-0000-4000-8000-0000000000<01..40>
-- The three demo logins must already exist in auth.users (scripts/create-demo-users.ts):
--   employee@taohr.test → #14 Joshua Dela Cruz (agent)        role employee
--   manager@taohr.test  → #10 Kristine Santos (team lead)     role manager
--   hr@taohr.test       → #03 Maricel Reyes (HR Manager)      role hr_admin

create function public.reset_demo()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Tell triggers (cycle check now, audit + demo guards later) to stand aside during the reset.
  perform set_config('taohr.resetting', 'on', true);

  -- ── Wipe ────────────────────────────────────────────────────────────────────
  delete from public.user_roles;
  update public.departments set head_employee_id = null;
  delete from public.employees;          -- cascades to employment, personal, IDs, contacts
  delete from public.departments;

  -- ── Departments ─────────────────────────────────────────────────────────────
  insert into public.departments (id, name) values
    ('d0000000-0000-4000-8000-000000000001', 'Executive'),
    ('d0000000-0000-4000-8000-000000000002', 'Operations'),
    ('d0000000-0000-4000-8000-000000000003', 'Quality Assurance'),
    ('d0000000-0000-4000-8000-000000000004', 'Workforce Management'),
    ('d0000000-0000-4000-8000-000000000005', 'Human Resources'),
    ('d0000000-0000-4000-8000-000000000006', 'Finance'),
    ('d0000000-0000-4000-8000-000000000007', 'IT');

  -- ── People ──────────────────────────────────────────────────────────────────
  drop table if exists pg_temp.taohr_seed;
  create temporary table taohr_seed (
    n int primary key,
    first_name text, middle_name text, last_name text, preferred_name text,
    job_title text, dept int, manager int, status public.employee_status, persona text,
    employment_type public.employment_type, hire_date date, separation_date date,
    birth_date date, sex text, civil_status text,
    street text, city text, province text, postal_code text,
    contact_name text, contact_relationship text
  ) on commit drop;

  insert into pg_temp.taohr_seed values
    ( 1, 'Ramon', 'Ilagan', 'Villanueva', null, 'President & CEO', 1, null, 'active', null, 'regular', '2012-03-01', null, '1971-05-14', 'male', 'married', '18 Sapphire Road, Ortigas Center', 'Pasig City', 'Metro Manila', '1605', 'Teresa Villanueva', 'Spouse'),
    ( 2, 'Liza', 'Marquez', 'Mendoza', null, 'Operations Director', 2, 1, 'active', null, 'regular', '2013-07-15', null, '1978-11-02', 'female', 'married', '22 Emerald Avenue, Ortigas Center', 'Pasig City', 'Metro Manila', '1605', 'Arturo Mendoza', 'Spouse'),
    ( 3, 'Maricel', 'Tolentino', 'Reyes', 'Cel', 'HR Manager', 5, 1, 'active', 'hr', 'regular', '2015-02-09', null, '1983-04-21', 'female', 'married', '7 Kapitolyo Street, Brgy. Kapitolyo', 'Pasig City', 'Metro Manila', '1603', 'Danilo Reyes', 'Spouse'),
    ( 4, 'Antonio', 'Salonga', 'Bautista', 'Tony', 'Finance Manager', 6, 1, 'active', null, 'regular', '2014-09-01', null, '1976-08-30', 'male', 'married', '45 Shaw Boulevard', 'Mandaluyong City', 'Metro Manila', '1552', 'Lorna Bautista', 'Spouse'),
    ( 5, 'Jerome', 'Ang', 'Tan', null, 'IT Manager', 7, 1, 'active', null, 'regular', '2016-01-18', null, '1985-12-11', 'male', 'single', '12 Katipunan Avenue, Loyola Heights', 'Quezon City', 'Metro Manila', '1108', 'Grace Tan', 'Mother'),
    ( 6, 'Grace', 'Dimaculangan', 'Aquino', null, 'Quality Assurance Manager', 3, 2, 'active', null, 'regular', '2017-05-22', null, '1987-03-09', 'female', 'married', '90 Ortigas Avenue Extension', 'Cainta', 'Rizal', '1900', 'Joel Aquino', 'Spouse'),
    ( 7, 'Paolo', 'Rivera', 'Garcia', 'Pao', 'Workforce Management Manager', 4, 2, 'active', null, 'regular', '2017-08-14', null, '1988-06-25', 'male', 'married', '3 Marcos Highway, Brgy. Santo Niño', 'Marikina City', 'Metro Manila', '1800', 'Isabel Garcia', 'Spouse'),
    ( 8, 'Carmela', 'Uy', 'Flores', 'Mela', 'Account Manager, Telco', 2, 2, 'active', null, 'regular', '2016-10-03', null, '1986-09-17', 'female', 'single', '28 San Miguel Avenue, Ortigas Center', 'Pasig City', 'Metro Manila', '1605', 'Lourdes Flores', 'Mother'),
    ( 9, 'Dennis', 'Lacsamana', 'Ramos', null, 'Account Manager, Retail', 2, 2, 'active', null, 'regular', '2018-02-05', null, '1984-01-29', 'male', 'married', '61 C. Raymundo Avenue, Maybunga', 'Pasig City', 'Metro Manila', '1607', 'Cristina Ramos', 'Spouse'),
    (10, 'Kristine', 'Abad', 'Santos', 'Tin', 'Team Lead', 2, 8, 'active', 'manager', 'regular', '2019-06-10', null, '1992-07-04', 'female', 'single', '15 Pioneer Street, Brgy. Highway Hills', 'Mandaluyong City', 'Metro Manila', '1550', 'Celia Santos', 'Mother'),
    (11, 'Mark Anthony', 'Co', 'Lim', 'Mak', 'Team Lead', 2, 8, 'active', null, 'regular', '2019-11-18', null, '1991-02-14', 'male', 'married', '9 Mercedes Avenue, Brgy. San Miguel', 'Pasig City', 'Metro Manila', '1600', 'Jenny Lim', 'Spouse'),
    (12, 'Jasmine', 'Ocampo', 'Castillo', 'Jas', 'Team Lead', 2, 9, 'active', null, 'regular', '2020-03-02', null, '1993-10-08', 'female', 'single', '33 Dr. Sixto Antonio Avenue, Brgy. Caniogan', 'Pasig City', 'Metro Manila', '1606', 'Rogelio Castillo', 'Father'),
    (13, 'Bea', 'Lazaro', 'Navarro', null, 'Senior Customer Service Representative', 2, 10, 'active', null, 'regular', '2020-08-17', null, '1995-05-30', 'female', 'single', '4 Elisco Road, Brgy. San Joaquin', 'Pasig City', 'Metro Manila', '1601', 'Norma Navarro', 'Mother'),
    (14, 'Joshua', 'Manalastas', 'Dela Cruz', 'Josh', 'Customer Service Representative', 2, 10, 'active', 'employee', 'regular', '2022-01-10', null, '1998-03-22', 'male', 'single', '21 Calle Industria, Brgy. Bagumbayan', 'Quezon City', 'Metro Manila', '1110', 'Rosario Dela Cruz', 'Mother'),
    (15, 'Angelica', 'Ramos', 'Torres', 'Gel', 'Customer Service Representative', 2, 10, 'active', null, 'regular', '2021-09-06', null, '1997-12-01', 'female', 'single', '17 Amang Rodriguez Avenue, Brgy. Manggahan', 'Pasig City', 'Metro Manila', '1611', 'Edwin Torres', 'Father'),
    (16, 'Rafael', 'Santiago', 'Domingo', 'Raf', 'Customer Service Representative', 2, 10, 'active', null, 'probationary', '2026-08-03', null, '2001-06-18', 'male', 'single', '8 Pinagbuhatan Road', 'Pasig City', 'Metro Manila', '1602', 'Marites Domingo', 'Mother'),
    (17, 'Nicole', 'Villar', 'Pascual', 'Nikki', 'Customer Service Representative', 2, 13, 'active', null, 'regular', '2023-02-13', null, '1999-09-09', 'female', 'single', '52 E. Rodriguez Jr. Avenue, Brgy. Ugong Norte', 'Quezon City', 'Metro Manila', '1110', 'Carlo Pascual', 'Brother'),
    (18, 'Miguel', 'Ferrer', 'Sarmiento', 'Migs', 'Customer Service Representative', 2, 13, 'active', null, 'regular', '2023-05-29', null, '2000-01-26', 'male', 'single', '11 Sumulong Highway, Brgy. Santo Domingo', 'Cainta', 'Rizal', '1900', 'Liwayway Sarmiento', 'Mother'),
    (19, 'Patricia', 'Gomez', 'Gonzales', 'Pat', 'Customer Service Representative', 2, 11, 'active', null, 'regular', '2021-04-12', null, '1996-11-15', 'female', 'married', '26 Market Avenue, Brgy. San Nicolas', 'Pasig City', 'Metro Manila', '1600', 'Ryan Gonzales', 'Spouse'),
    (20, 'Kevin', 'Dizon', 'Manalo', null, 'Customer Service Representative', 2, 11, 'active', null, 'regular', '2022-07-25', null, '1999-04-03', 'male', 'single', '6 Boni Avenue, Brgy. Malamig', 'Mandaluyong City', 'Metro Manila', '1550', 'Amelia Manalo', 'Mother'),
    (21, 'Shiela Mae', 'Cruz', 'Ocampo', 'Shie', 'Customer Service Representative', 2, 11, 'active', null, 'probationary', '2026-09-14', null, '2002-08-20', 'female', 'single', '39 Sandoval Avenue, Brgy. Pinagbuhatan', 'Pasig City', 'Metro Manila', '1602', 'Ernesto Ocampo', 'Father'),
    (22, 'John Carlo', 'Mercado', 'Rivera', 'JC', 'Customer Service Representative', 2, 11, 'active', null, 'contractual', '2025-11-03', null, '2000-10-31', 'male', 'single', '14 Lopez Jaena Street, Brgy. Rosario', 'Pasig City', 'Metro Manila', '1609', 'Gloria Rivera', 'Mother'),
    (23, 'Andrea', 'Pineda', 'Salazar', 'Andi', 'Customer Service Representative', 2, 12, 'active', null, 'regular', '2021-10-18', null, '1997-02-07', 'female', 'single', '30 Taytay Diversion Road', 'Taytay', 'Rizal', '1920', 'Melinda Salazar', 'Mother'),
    (24, 'Christian', 'Lopez', 'Perez', 'Chris', 'Customer Service Representative', 2, 12, 'active', null, 'regular', '2022-03-28', null, '1998-07-12', 'male', 'single', '2 Caruncho Avenue, Brgy. Malinao', 'Pasig City', 'Metro Manila', '1600', 'Benjamin Perez', 'Father'),
    (25, 'Hazel', 'Medina', 'Dizon', null, 'Customer Service Representative', 2, 12, 'active', null, 'regular', '2023-08-07', null, '2001-03-16', 'female', 'single', '19 Julia Vargas Avenue, Ugong', 'Pasig City', 'Metro Manila', '1604', 'Felicidad Dizon', 'Grandmother'),
    (26, 'Marvin', 'Castro', 'Cabrera', null, 'Customer Service Representative', 2, 12, 'inactive', null, 'regular', '2020-11-09', '2025-06-30', '1996-05-05', 'male', 'married', '44 Ortigas Extension, Brgy. Rosario', 'Pasig City', 'Metro Manila', '1609', 'Jocelyn Cabrera', 'Spouse'),
    (27, 'Ella', 'Bernardo', 'Jimenez', null, 'Quality Analyst', 3, 6, 'active', null, 'regular', '2021-01-25', null, '1994-09-28', 'female', 'single', '5 Eulogio Rodriguez Avenue, Brgy. Bagong Ilog', 'Pasig City', 'Metro Manila', '1600', 'Ramil Jimenez', 'Father'),
    (28, 'Noel', 'Aguirre', 'Fernandez', null, 'Quality Analyst', 3, 6, 'active', null, 'contractual', '2025-04-21', null, '1993-12-24', 'male', 'married', '27 J.P. Rizal Street, Brgy. Concepcion Uno', 'Marikina City', 'Metro Manila', '1807', 'Sheryl Fernandez', 'Spouse'),
    (29, 'Trisha', 'Mae', 'Valdez', null, 'Real-Time Analyst', 4, 7, 'active', null, 'regular', '2022-05-16', null, '1997-06-02', 'female', 'single', '10 Banaba Street, Brgy. Pineda', 'Pasig City', 'Metro Manila', '1603', 'Analyn Valdez', 'Sister'),
    (30, 'Ronald', 'Sison', 'Aguilar', 'Ron', 'Scheduling Analyst', 4, 7, 'active', null, 'regular', '2019-09-23', null, '1990-10-19', 'male', 'married', '36 Felix Avenue', 'Cainta', 'Rizal', '1900', 'Maribel Aguilar', 'Spouse'),
    (31, 'Camille', 'Javier', 'Soriano', 'Cams', 'HR Generalist', 5, 3, 'active', null, 'regular', '2020-06-01', null, '1993-01-13', 'female', 'married', '13 Kalayaan Avenue, Brgy. Pinagkaisahan', 'Makati City', 'Metro Manila', '1213', 'Joseph Soriano', 'Spouse'),
    (32, 'Jayson', 'Ilustre', 'Morales', null, 'Recruitment Specialist', 5, 3, 'active', null, 'regular', '2022-10-10', null, '1995-08-06', 'male', 'single', '20 Westbank Road, Brgy. Maybunga', 'Pasig City', 'Metro Manila', '1607', 'Nenita Morales', 'Mother'),
    (33, 'Rowena', 'Santos', 'Panganiban', 'Weng', 'Payroll Specialist', 6, 4, 'active', null, 'regular', '2018-04-16', null, '1989-02-27', 'female', 'married', '41 A. Mabini Street, Brgy. Kapasigan', 'Pasig City', 'Metro Manila', '1600', 'Alfredo Panganiban', 'Spouse'),
    (34, 'Arnel', 'Bautista', 'De Guzman', null, 'Accountant', 6, 4, 'active', null, 'regular', '2021-07-05', null, '1991-11-21', 'male', 'single', '25 Gen. T. de Leon Street, Brgy. Santa Lucia', 'San Juan City', 'Metro Manila', '1500', 'Remedios De Guzman', 'Mother'),
    (35, 'Bryan', 'Tiu', 'Lacson', null, 'Systems Administrator', 7, 5, 'active', null, 'regular', '2020-02-17', null, '1992-04-09', 'male', 'single', '16 Valle Verde Drive, Brgy. Ugong', 'Pasig City', 'Metro Manila', '1604', 'Rodel Lacson', 'Father'),
    (36, 'Mae', 'Robles', 'Hernandez', null, 'IT Support Specialist', 7, 5, 'active', null, 'probationary', '2026-10-01', null, '2002-12-05', 'female', 'single', '7 Countryside Road, Brgy. Santolan', 'Pasig City', 'Metro Manila', '1610', 'Elena Hernandez', 'Mother'),
    (37, 'Joy', 'Navarro', 'Villareal', null, 'Executive Assistant', 1, 1, 'active', null, 'regular', '2018-08-27', null, '1990-05-23', 'female', 'married', '50 Meralco Avenue, Brgy. San Antonio', 'Pasig City', 'Metro Manila', '1605', 'Nestor Villareal', 'Spouse'),
    (38, 'Lorraine', 'Cortez', 'Cruz', 'Lor', 'Training Specialist', 2, 2, 'active', null, 'project_based', '2026-06-15', null, '1994-03-31', 'female', 'single', '23 Ortigas Avenue, Brgy. Greenhills', 'San Juan City', 'Metro Manila', '1502', 'Rodrigo Cruz', 'Father'),
    (39, 'Gerald', 'Tan', 'Mercado', null, 'Recruitment Assistant', 5, 3, 'inactive', null, 'contractual', '2024-05-06', '2025-05-05', '1999-08-14', 'male', 'single', '31 Cabrera Road, Brgy. Dolores', 'Taytay', 'Rizal', '1920', 'Virgilio Mercado', 'Father'),
    (40, 'Kimberly', 'Sy', 'Yap', 'Kim', 'Customer Service Representative', 2, 12, 'active', null, 'regular', '2024-02-19', null, '2000-07-28', 'female', 'single', '12 Santolan Road, Brgy. Corazon de Jesus', 'San Juan City', 'Metro Manila', '1500', 'Henry Yap', 'Father');

  insert into public.employees (
    id, first_name, middle_name, last_name, preferred_name, job_title, department_id, manager_id,
    work_email, work_phone, status, is_demo_persona
  )
  select
    ('e0000000-0000-4000-8000-0000000000' || lpad(s.n::text, 2, '0'))::uuid,
    s.first_name, s.middle_name, s.last_name, s.preferred_name, s.job_title,
    ('d0000000-0000-4000-8000-00000000000' || s.dept)::uuid,
    case when s.manager is null then null
         else ('e0000000-0000-4000-8000-0000000000' || lpad(s.manager::text, 2, '0'))::uuid end,
    lower(replace(s.first_name, ' ', '') || '.' || replace(s.last_name, ' ', '')) || '@bituin.test',
    '+63 2 8631 ' || lpad((4100 + s.n)::text, 4, '0'),
    s.status,
    s.persona is not null
  from pg_temp.taohr_seed s;

  insert into public.employee_employment (employee_id, employee_no, employment_type, hire_date, separation_date)
  select
    ('e0000000-0000-4000-8000-0000000000' || lpad(s.n::text, 2, '0'))::uuid,
    'BCS-' || lpad(s.n::text, 4, '0'),
    s.employment_type, s.hire_date, s.separation_date
  from pg_temp.taohr_seed s;

  insert into public.employee_personal (
    employee_id, birth_date, sex, civil_status, personal_email, personal_phone,
    address_line, city, province, postal_code
  )
  select
    ('e0000000-0000-4000-8000-0000000000' || lpad(s.n::text, 2, '0'))::uuid,
    s.birth_date, s.sex, s.civil_status,
    lower(replace(s.first_name, ' ', '') || replace(s.last_name, ' ', '')) || s.n || '@mail.test',
    '+63 917 555 ' || lpad((100 + s.n)::text, 4, '0'),
    s.street, s.city, s.province, s.postal_code
  from pg_temp.taohr_seed s;

  -- Fake but correctly formatted Philippine government IDs, derived from the employee number.
  insert into public.employee_government_ids (employee_id, sss_no, philhealth_no, pagibig_no, tin)
  select
    ('e0000000-0000-4000-8000-0000000000' || lpad(s.n::text, 2, '0'))::uuid,
    lpad((30 + s.n % 10)::text, 2, '0') || '-' || lpad((1000000 + s.n * 7919)::text, 7, '0') || '-' || (s.n % 10),
    lpad((10 + s.n % 5)::text, 2, '0') || '-' || lpad((200000000 + s.n * 104729)::text, 9, '0') || '-' || ((s.n * 3) % 10),
    '1210-' || lpad((1000 + s.n * 37)::text, 4, '0') || '-' || lpad((5000 + s.n * 91)::text, 4, '0'),
    lpad((100 + s.n * 13)::text, 3, '0') || '-' || lpad((200 + s.n * 7)::text, 3, '0') || '-'
      || lpad((300 + s.n * 11)::text, 3, '0') || '-000'
  from pg_temp.taohr_seed s;

  insert into public.emergency_contacts (employee_id, name, relationship, phone)
  select
    ('e0000000-0000-4000-8000-0000000000' || lpad(s.n::text, 2, '0'))::uuid,
    s.contact_name, s.contact_relationship,
    '+63 918 555 ' || lpad((200 + s.n)::text, 4, '0')
  from pg_temp.taohr_seed s;

  -- ── Department heads ────────────────────────────────────────────────────────
  update public.departments d
  set head_employee_id = h.employee_id::uuid
  from (values
    ('d0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002'),
    ('d0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000006'),
    ('d0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000007'),
    ('d0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000003'),
    ('d0000000-0000-4000-8000-000000000006', 'e0000000-0000-4000-8000-000000000004'),
    ('d0000000-0000-4000-8000-000000000007', 'e0000000-0000-4000-8000-000000000005')
  ) as h (department_id, employee_id)
  where d.id = h.department_id::uuid;

  -- ── Link the three demo logins and give them roles ──────────────────────────
  update public.employees e
  set user_id = u.id
  from (values
    ('employee@taohr.test', 'e0000000-0000-4000-8000-000000000014'),
    ('manager@taohr.test',  'e0000000-0000-4000-8000-000000000010'),
    ('hr@taohr.test',       'e0000000-0000-4000-8000-000000000003')
  ) as p (email, employee_id)
  join auth.users u on u.email = p.email
  where e.id = p.employee_id::uuid;

  insert into public.user_roles (user_id, role)
  select u.id, p.role::public.app_role
  from (values
    ('employee@taohr.test', 'employee'),
    ('manager@taohr.test',  'manager'),
    ('hr@taohr.test',       'hr_admin')
  ) as p (email, role)
  join auth.users u on u.email = p.email;

  -- The reset itself is not something anyone did, so start with an empty audit log.
  delete from public.audit_log;
end;
$$;

-- Only the service role (the hourly reset job and tests) may reset. 0004 also allows HR Admin.
revoke execute on function public.reset_demo() from public, anon, authenticated;
grant execute on function public.reset_demo() to service_role;
