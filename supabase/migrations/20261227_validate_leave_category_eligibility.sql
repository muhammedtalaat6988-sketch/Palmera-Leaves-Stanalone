-- Enforce the agreed leave category rules on the database, not only in the UI.
-- Category 82 includes employees who have completed exactly 10 years.
create or replace function public.validate_leave_request()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_employee record;
  v_category_code integer;
  v_ten_year_boundary date := (current_date - interval '10 years')::date;
begin
  select e.is_active, e.hire_date, e.auth_user_id, e.department
    into v_employee
  from public.employees e
  where e.id = new.employee_id
  for update;

  if not found or not v_employee.is_active then
    raise exception 'لا يمكن تسجيل إجازة لموظف غير نشط أو غير موجود';
  end if;

  select c.code into v_category_code
  from public.leave_categories c
  where c.id = new.category_id and c.is_active = true;

  if not found then
    raise exception 'نوع الإجازة غير موجود أو غير مفعل';
  end if;

  if v_category_code = 73 then
    if v_employee.hire_date is null or v_employee.hire_date <= v_ten_year_boundary then
      raise exception 'الفئة 73 مخصصة لمن لم يكمل 10 سنوات خدمة؛ راجع تاريخ التعيين أو اختر الفئة 82';
    end if;
  elsif v_category_code = 82 then
    if v_employee.hire_date is null or v_employee.hire_date > v_ten_year_boundary then
      raise exception 'الفئة 82 مخصصة لمن أكمل 10 سنوات خدمة؛ راجع تاريخ التعيين أو اختر الفئة 73';
    end if;
  elsif v_category_code = 96 then
    if not exists (
      select 1 from public.profiles p
      where p.id = v_employee.auth_user_id
        and p.role = 'department_manager'
        and p.managed_department = 'الزراعة'
        and v_employee.department = 'الزراعة'
    ) then
      raise exception 'الفئة 96 مخصصة لرئيس قسم الزراعة فقط';
    end if;
  else
    raise exception 'فئة الإجازة غير مدعومة في هذا النظام';
  end if;

  if new.status in ('pending','approved') and exists (
    select 1 from public.leave_requests r
    where r.employee_id = new.employee_id
      and r.id is distinct from new.id
      and r.status in ('pending','approved')
      and daterange(r.start_date,r.end_date,'[]')
          && daterange(new.start_date,new.end_date,'[]')
  ) then
    raise exception 'يوجد طلب إجازة آخر متداخل مع هذه الفترة';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_leave_request() from public, anon, authenticated;
