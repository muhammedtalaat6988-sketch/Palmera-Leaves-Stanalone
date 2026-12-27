-- Align the exact 10-year service boundary with the agreed category rule:
-- category 82 includes employees who have completed exactly 10 years.
create or replace function public.accrue_monthly_leave_balances()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_boundary date := (current_date - interval '10 years')::date;
  v_employee record;
  v_category record;
  v_inserted_id bigint;
  v_count integer := 0;
begin
  for v_employee in
    select e.id, e.added_on, e.hire_date, e.auth_user_id
    from public.employees e
    where e.is_active = true and e.added_on < v_month
  loop
    for v_category in
      select c.id, c.monthly_accrual
      from public.leave_categories c
      where c.is_active = true and c.monthly_accrual > 0
        and (
          (c.code = 73 and v_employee.hire_date is not null and v_employee.hire_date > v_boundary)
          or (c.code = 82 and v_employee.hire_date is not null and v_employee.hire_date <= v_boundary)
          or (c.code = 96 and exists (
            select 1 from public.profiles p
            where p.id = v_employee.auth_user_id
              and p.role = 'department_manager'
              and p.managed_department = 'الزراعة'
          ))
        )
    loop
      insert into public.leave_balance_transactions
        (employee_id, category_id, transaction_type, amount, note, period_start)
      values
        (v_employee.id, v_category.id, 'accrual', v_category.monthly_accrual,
         'استحقاق شهري آلي عن ' || to_char(v_month, 'YYYY-MM'), v_month)
      on conflict (employee_id, category_id, period_start)
        where transaction_type = 'accrual' and period_start is not null
      do nothing
      returning id into v_inserted_id;

      if v_inserted_id is not null then
        insert into public.employee_leave_balances
          (employee_id, category_id, carryover, accrued, used, updated_at)
        values (v_employee.id, v_category.id, 0, v_category.monthly_accrual, 0, now())
        on conflict (employee_id, category_id)
        do update set
          accrued = public.employee_leave_balances.accrued + excluded.accrued,
          updated_at = now();
        v_count := v_count + 1;
      end if;
      v_inserted_id := null;
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.accrue_monthly_leave_balances() from public, anon, authenticated;
