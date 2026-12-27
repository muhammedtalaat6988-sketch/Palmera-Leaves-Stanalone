-- Record profile role/department changes without storing email addresses or other profile data.
create or replace function public.capture_leave_audit_log()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_employee uuid;
  v_department text;
  v_entity_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;

  if tg_table_name = 'profiles' then
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
    v_department := coalesce(v_new->>'managed_department', v_old->>'managed_department');
    if tg_op <> 'INSERT' then
      v_old := jsonb_build_object('role', old.role, 'managed_department', old.managed_department);
    end if;
    if tg_op <> 'DELETE' then
      v_new := jsonb_build_object('role', new.role, 'managed_department', new.managed_department);
    end if;
  elsif tg_table_name = 'employees' then
    v_employee := coalesce((v_new->>'id')::uuid, (v_old->>'id')::uuid);
    v_department := coalesce(v_new->>'department', v_old->>'department');
    v_entity_id := v_employee::text;
    v_old := v_old - 'auth_user_id';
    v_new := v_new - 'auth_user_id';
  elsif tg_table_name = 'leave_requests' then
    v_employee := coalesce((v_new->>'employee_id')::uuid, (v_old->>'employee_id')::uuid);
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
    select e.department into v_department from public.employees e where e.id = v_employee;
  elsif tg_table_name = 'employee_leave_balances' then
    v_employee := coalesce((v_new->>'employee_id')::uuid, (v_old->>'employee_id')::uuid);
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
    select e.department into v_department from public.employees e where e.id = v_employee;
  elsif tg_table_name = 'leave_balance_transactions' then
    v_employee := coalesce((v_new->>'employee_id')::uuid, (v_old->>'employee_id')::uuid);
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
    select e.department into v_department from public.employees e where e.id = v_employee;
  elsif tg_table_name = 'leave_categories' then
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
  else
    v_entity_id := coalesce(v_new->>'id', v_old->>'id');
  end if;

  insert into public.audit_logs
    (actor_id, action, entity_type, entity_id, employee_id, department, old_data, new_data)
  values
    (auth.uid(), tg_op, tg_table_name, v_entity_id, v_employee, v_department, v_old, v_new);

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles
after insert or update or delete on public.profiles
for each row execute function public.capture_leave_audit_log();

-- Remove duplicate checks while retaining one named constraint for each rule.
alter table public.leave_requests
  drop constraint if exists leave_requests_check,
  drop constraint if exists leave_requests_days_check;
