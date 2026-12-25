-- Consolidate overlapping RLS policies and remove direct API access to internal scope helpers.
-- Employees read their own record; managers read/update only their department; admins manage all.

drop policy if exists "Admins and scoped managers manage employee records" on public.employees;
drop policy if exists "Employees read own linked record" on public.employees;
create policy "Read employees in permitted scope" on public.employees for select to authenticated
using (
 auth_user_id=(select auth.uid()) or exists (
  select 1 from public.profiles p where p.id=(select auth.uid())
  and (p.role='admin' or (p.role='department_manager' and p.managed_department=employees.department))
 )
);
create policy "Admins and scoped managers update employee records" on public.employees for update to authenticated
using (exists (
 select 1 from public.profiles p where p.id=(select auth.uid())
 and (p.role='admin' or (p.role='department_manager' and p.managed_department=employees.department))
))
with check (exists (
 select 1 from public.profiles p where p.id=(select auth.uid())
 and (p.role='admin' or (p.role='department_manager' and p.managed_department=employees.department))
));

drop policy if exists "Admins and scoped managers manage balances" on public.employee_leave_balances;
drop policy if exists "Employees read own balances" on public.employee_leave_balances;
create policy "Read balances in permitted scope" on public.employee_leave_balances for select to authenticated
using (exists (
 select 1 from public.employees e where e.id=employee_leave_balances.employee_id
 and (e.auth_user_id=(select auth.uid()) or exists (
  select 1 from public.profiles p where p.id=(select auth.uid())
  and (p.role='admin' or (p.role='department_manager' and p.managed_department=e.department))
 ))
));

drop policy if exists "Admins and scoped managers read balance transactions" on public.leave_balance_transactions;
drop policy if exists "Employees read own transactions" on public.leave_balance_transactions;
create policy "Read transactions in permitted scope" on public.leave_balance_transactions for select to authenticated
using (exists (
 select 1 from public.employees e where e.id=leave_balance_transactions.employee_id
 and (e.auth_user_id=(select auth.uid()) or exists (
  select 1 from public.profiles p where p.id=(select auth.uid())
  and (p.role='admin' or (p.role='department_manager' and p.managed_department=e.department))
 ))
));

drop policy if exists "Admins and scoped managers manage leave requests" on public.leave_requests;
drop policy if exists "Employees read own requests" on public.leave_requests;
drop policy if exists "Employees submit own requests" on public.leave_requests;
create policy "Read leave requests in permitted scope" on public.leave_requests for select to authenticated
using (exists (
 select 1 from public.employees e where e.id=leave_requests.employee_id
 and (e.auth_user_id=(select auth.uid()) or exists (
  select 1 from public.profiles p where p.id=(select auth.uid())
  and (p.role='admin' or (p.role='department_manager' and p.managed_department=e.department))
 ))
));
create policy "Submit leave requests in permitted scope" on public.leave_requests for insert to authenticated
with check (
 requested_by=(select auth.uid()) and exists (
  select 1 from public.employees e where e.id=leave_requests.employee_id and e.is_active
  and (e.auth_user_id=(select auth.uid()) or exists (
   select 1 from public.profiles p where p.id=(select auth.uid())
   and (p.role='admin' or (p.role='department_manager' and p.managed_department=e.department))
  ))
 )
);

drop policy if exists "Admins manage leave categories" on public.leave_categories;
create policy "Admins update leave categories" on public.leave_categories for update to authenticated
using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

drop policy if exists "Admins and scoped managers read audit logs" on public.audit_logs;
create policy "Admins and scoped managers read audit logs" on public.audit_logs for select to authenticated
using (exists (
 select 1 from public.profiles p where p.id=(select auth.uid())
 and (p.role='admin' or (p.role='department_manager' and p.managed_department=audit_logs.department))
));

revoke all on function public.can_manage_department(text) from public,anon,authenticated;
revoke all on function public.can_manage_employee(uuid) from public,anon,authenticated;
revoke all on function public.is_department_manager() from public,anon,authenticated;
