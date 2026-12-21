-- Applied to Supabase project hzrlvdmgypsehfpnbmzl on 2026-12-21.
-- Re-runnable reference migration: least-privilege grants, audit log, atomic opening balances and leave validation.

revoke all privileges on table public.profiles, public.employees, public.leave_categories,
  public.employee_leave_balances, public.leave_requests, public.leave_balance_transactions
from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (must_change_password) on public.profiles to authenticated;
grant select on public.employees to authenticated;
grant update (full_name, department, job_title, hire_date, notes, is_active) on public.employees to authenticated;
grant select on public.leave_categories to authenticated;
grant update (name, annual_entitlement, monthly_accrual) on public.leave_categories to authenticated;
grant select on public.employee_leave_balances to authenticated;
grant select, insert (employee_id, category_id, start_date, end_date, days, reason, requested_by) on public.leave_requests to authenticated;
grant select on public.leave_balance_transactions to authenticated;

create table if not exists public.audit_logs (
 id bigint generated always as identity primary key,
 actor_id uuid,
 action text not null check (action in ('INSERT','UPDATE','DELETE')),
 entity_type text not null,
 entity_id text not null,
 employee_id uuid,
 department text,
 old_data jsonb,
 new_data jsonb,
 created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_department_created_idx on public.audit_logs(department,created_at desc);
create index if not exists audit_logs_employee_created_idx on public.audit_logs(employee_id,created_at desc);
alter table public.audit_logs enable row level security;
drop policy if exists "Admins and scoped managers read audit logs" on public.audit_logs;
create policy "Admins and scoped managers read audit logs" on public.audit_logs for select to authenticated
using (public.is_admin() or public.can_manage_department(department));
revoke all privileges on table public.audit_logs from anon,authenticated;
grant select on public.audit_logs to authenticated;

create or replace function public.capture_leave_audit_log()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
 v_old jsonb; v_new jsonb; v_employee uuid; v_department text; v_entity_id text;
begin
 if tg_op <> 'INSERT' then v_old:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then v_new:=to_jsonb(new); end if;
 if tg_table_name='employees' then
  v_employee:=coalesce((v_new->>'id')::uuid,(v_old->>'id')::uuid);
  v_department:=coalesce(v_new->>'department',v_old->>'department');
  v_entity_id:=v_employee::text;
  v_old:=v_old-'auth_user_id'; v_new:=v_new-'auth_user_id';
 elsif tg_table_name='leave_requests' then
  v_employee:=coalesce((v_new->>'employee_id')::uuid,(v_old->>'employee_id')::uuid);
  v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
  select e.department into v_department from public.employees e where e.id=v_employee;
 elsif tg_table_name='employee_leave_balances' then
  v_employee:=coalesce((v_new->>'employee_id')::uuid,(v_old->>'employee_id')::uuid);
  v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
  select e.department into v_department from public.employees e where e.id=v_employee;
 elsif tg_table_name='leave_categories' then
  v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
 else
  v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
 end if;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,employee_id,department,old_data,new_data)
 values(auth.uid(),tg_op,tg_table_name,v_entity_id,v_employee,v_department,v_old,v_new);
 if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function public.capture_leave_audit_log() from public,anon,authenticated;
drop trigger if exists audit_employees on public.employees;
create trigger audit_employees after insert or update or delete on public.employees for each row execute function public.capture_leave_audit_log();
drop trigger if exists audit_leave_requests on public.leave_requests;
create trigger audit_leave_requests after insert or update or delete on public.leave_requests for each row execute function public.capture_leave_audit_log();
drop trigger if exists audit_employee_leave_balances on public.employee_leave_balances;
create trigger audit_employee_leave_balances after insert or update or delete on public.employee_leave_balances for each row execute function public.capture_leave_audit_log();
drop trigger if exists audit_leave_categories on public.leave_categories;
create trigger audit_leave_categories after insert or update or delete on public.leave_categories for each row execute function public.capture_leave_audit_log();

create or replace function public.set_employee_leave_balance(p_employee_id uuid,p_category_id bigint,p_carryover numeric,p_accrued numeric)
returns void language plpgsql security definer set search_path to ''
as $$
declare
 v_balance public.employee_leave_balances%rowtype; v_user uuid:=auth.uid(); v_is_new boolean:=false;
 v_carry_delta numeric(8,2); v_accrued_delta numeric(8,2);
begin
 if not public.can_manage_employee(p_employee_id) then raise exception 'غير مصرح لك بتعديل أرصدة هذا القسم'; end if;
 if p_carryover is null or p_accrued is null or p_carryover<0 or p_accrued<0 then raise exception 'لا يمكن إدخال رصيد سالب أو فارغ'; end if;
 select * into v_balance from public.employee_leave_balances where employee_id=p_employee_id and category_id=p_category_id for update;
 if not found then
  v_is_new:=true;
  insert into public.employee_leave_balances(employee_id,category_id,carryover,accrued,used) values(p_employee_id,p_category_id,p_carryover,p_accrued,0) returning * into v_balance;
  v_carry_delta:=p_carryover; v_accrued_delta:=p_accrued;
 else
  if p_carryover+p_accrued<v_balance.used then raise exception 'لا يمكن جعل الرصيد المتاح أقل من الأيام المستخدمة بالفعل'; end if;
  v_carry_delta:=p_carryover-v_balance.carryover; v_accrued_delta:=p_accrued-v_balance.accrued;
  update public.employee_leave_balances set carryover=p_carryover,accrued=p_accrued,updated_at=now() where id=v_balance.id;
 end if;
 if v_carry_delta<>0 then
  insert into public.leave_balance_transactions(employee_id,category_id,transaction_type,amount,note,created_by)
  values(p_employee_id,p_category_id,case when v_is_new then 'carryover' else 'adjustment' end,v_carry_delta,case when v_is_new then 'رصيد ترحيل افتتاحي' else 'تعديل الرصيد المرحّل' end,v_user);
 end if;
 if v_accrued_delta<>0 then
  insert into public.leave_balance_transactions(employee_id,category_id,transaction_type,amount,note,created_by)
  values(p_employee_id,p_category_id,case when v_is_new then 'accrual' else 'adjustment' end,v_accrued_delta,case when v_is_new then 'رصيد مستحق افتتاحي' else 'تعديل الرصيد المستحق' end,v_user);
 end if;
end;
$$;

create or replace function public.set_employee_initial_balances(p_employee_id uuid,p_balances jsonb)
returns void language plpgsql security definer set search_path to ''
as $$
declare v_item record; v_code integer; v_amount numeric; v_category_id bigint;
begin
 if not public.can_manage_employee(p_employee_id) then raise exception 'غير مصرح لك بإنشاء أرصدة لهذا الموظف'; end if;
 if p_balances is null or jsonb_typeof(p_balances)<>'object' then raise exception 'بيانات الأرصدة الافتتاحية غير صحيحة'; end if;
 for v_item in select key,value from jsonb_each_text(p_balances) loop
  if v_item.key !~ '^[0-9]+$' then raise exception 'كود فئة الإجازة غير صحيح'; end if;
  v_code:=v_item.key::integer; v_amount:=v_item.value::numeric;
  if v_amount<0 then raise exception 'لا يمكن إدخال رصيد افتتاحي سالب'; end if;
  select id into v_category_id from public.leave_categories where code=v_code and is_active=true;
  if not found then raise exception 'فئة الإجازة % غير موجودة أو غير مفعلة',v_code; end if;
  perform public.set_employee_leave_balance(p_employee_id,v_category_id,v_amount,0);
 end loop;
end;
$$;
revoke all on function public.set_employee_initial_balances(uuid,jsonb) from public,anon;
grant execute on function public.set_employee_initial_balances(uuid,jsonb) to authenticated;

create or replace function public.review_leave_request(p_request_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path to ''
as $$
declare
 v_request public.leave_requests%rowtype; v_balance public.employee_leave_balances%rowtype;
 v_user uuid:=auth.uid(); v_available numeric(8,2); v_active boolean;
begin
 select * into v_request from public.leave_requests where id=p_request_id for update;
 if not found then raise exception 'الطلب غير موجود'; end if;
 if not public.can_manage_employee(v_request.employee_id) then raise exception 'غير مصرح لك بمراجعة طلبات هذا القسم'; end if;
 if v_request.status<>'pending' then raise exception 'تمت مراجعة هذا الطلب من قبل'; end if;
 if p_approve then
  select is_active into v_active from public.employees where id=v_request.employee_id for update;
  if not found or not v_active then raise exception 'لا يمكن اعتماد إجازة لموظف غير نشط'; end if;
  select * into v_balance from public.employee_leave_balances where employee_id=v_request.employee_id and category_id=v_request.category_id for update;
  if not found then raise exception 'لا يوجد رصيد مُعد لهذا الموظف'; end if;
  v_available:=v_balance.carryover+v_balance.accrued-v_balance.used;
  if v_available<v_request.days then raise exception 'الرصيد المتاح غير كافٍ'; end if;
  update public.employee_leave_balances set used=used+v_request.days,updated_at=now() where id=v_balance.id;
  insert into public.leave_balance_transactions(employee_id,category_id,request_id,transaction_type,amount,note,created_by)
  values(v_request.employee_id,v_request.category_id,v_request.id,'usage',v_request.days,'خصم إجازة معتمدة',v_user);
 end if;
 update public.leave_requests set status=case when p_approve then 'approved' else 'rejected' end,
  decided_by=v_user,decided_at=now(),decision_note=p_note where id=v_request.id;
end;
$$;

revoke all on function public.set_employee_leave_balance(uuid,bigint,numeric,numeric) from public,anon;
grant execute on function public.set_employee_leave_balance(uuid,bigint,numeric,numeric) to authenticated;

do $$
begin
 if not exists(select 1 from pg_constraint where conname='leave_requests_end_after_start') then
  alter table public.leave_requests add constraint leave_requests_end_after_start check(end_date>=start_date);
 end if;
 if not exists(select 1 from pg_constraint where conname='leave_requests_days_positive') then
  alter table public.leave_requests add constraint leave_requests_days_positive check(days>0);
 end if;
end;
$$;
