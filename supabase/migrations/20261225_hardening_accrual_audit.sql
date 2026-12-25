-- Palmera Leaves hardening: eligibility-scoped accrual, complete audit trail, and server-side rejection reason.
-- Accrual starts the month after added_on. hire_date is used only to select category 73/82.
-- Exactly 10 years is intentionally not assigned to either strict category until company policy confirms the boundary.
create or replace function public.accrue_monthly_leave_balances()
returns integer language plpgsql security definer set search_path to ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_boundary date := (current_date - interval '10 years')::date;
  v_employee record; v_category record; v_inserted_id bigint; v_count integer := 0;
begin
  for v_employee in
    select e.id,e.added_on,e.hire_date,e.auth_user_id
    from public.employees e where e.is_active=true and e.added_on<v_month
  loop
    for v_category in
      select c.id,c.monthly_accrual from public.leave_categories c
      where c.is_active=true and c.monthly_accrual>0 and (
        (c.code=73 and v_employee.hire_date is not null and v_employee.hire_date>v_boundary)
        or (c.code=82 and v_employee.hire_date is not null and v_employee.hire_date<v_boundary)
        or (c.code=96 and exists (
          select 1 from public.profiles p where p.id=v_employee.auth_user_id
          and p.role='department_manager' and p.managed_department='الزراعة'
        ))
      )
    loop
      insert into public.leave_balance_transactions(employee_id,category_id,transaction_type,amount,note,period_start)
      values(v_employee.id,v_category.id,'accrual',v_category.monthly_accrual,
        'استحقاق شهري آلي عن '||to_char(v_month,'YYYY-MM'),v_month)
      on conflict(employee_id,category_id,period_start)
        where transaction_type='accrual' and period_start is not null
      do nothing returning id into v_inserted_id;
      if v_inserted_id is not null then
        insert into public.employee_leave_balances(employee_id,category_id,carryover,accrued,used,updated_at)
        values(v_employee.id,v_category.id,0,v_category.monthly_accrual,0,now())
        on conflict(employee_id,category_id)
        do update set accrued=public.employee_leave_balances.accrued+excluded.accrued,updated_at=now();
        v_count:=v_count+1;
      end if;
      v_inserted_id:=null;
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.accrue_monthly_leave_balances() from public,anon,authenticated;
create index if not exists idx_leave_requests_employee_active_dates
on public.leave_requests(employee_id,start_date,end_date) where status in ('pending','approved');

create or replace function public.capture_leave_audit_log()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare v_old jsonb;v_new jsonb;v_employee uuid;v_department text;v_entity_id text;
begin
  if tg_op<>'INSERT' then v_old:=to_jsonb(old);end if;
  if tg_op<>'DELETE' then v_new:=to_jsonb(new);end if;
  if tg_table_name='employees' then
    v_employee:=coalesce((v_new->>'id')::uuid,(v_old->>'id')::uuid);
    v_department:=coalesce(v_new->>'department',v_old->>'department');v_entity_id:=v_employee::text;
    v_old:=v_old-'auth_user_id';v_new:=v_new-'auth_user_id';
  elsif tg_table_name in ('leave_requests','employee_leave_balances','leave_balance_transactions') then
    v_employee:=coalesce((v_new->>'employee_id')::uuid,(v_old->>'employee_id')::uuid);
    v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
    select e.department into v_department from public.employees e where e.id=v_employee;
  elsif tg_table_name='leave_categories' then
    v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
  else v_entity_id:=coalesce(v_new->>'id',v_old->>'id');
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,employee_id,department,old_data,new_data)
  values(auth.uid(),tg_op,tg_table_name,v_entity_id,v_employee,v_department,v_old,v_new);
  if tg_op='DELETE' then return old;else return new;end if;
end;
$$;
revoke all on function public.capture_leave_audit_log() from public,anon,authenticated;
drop trigger if exists audit_leave_balance_transactions on public.leave_balance_transactions;
create trigger audit_leave_balance_transactions after insert or update or delete
on public.leave_balance_transactions for each row execute function public.capture_leave_audit_log();

create or replace function public.review_leave_request(p_request_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path to ''
as $$
declare v_request public.leave_requests%rowtype;v_balance public.employee_leave_balances%rowtype;
v_user uuid:=auth.uid();v_available numeric(8,2);v_active boolean;
begin
  if p_approve is null then raise exception 'حدد قرار مراجعة الطلب';end if;
  if not p_approve and coalesce(btrim(p_note),'')='' then raise exception 'يجب تسجيل سبب الرفض';end if;
  select * into v_request from public.leave_requests where id=p_request_id for update;
  if not found then raise exception 'الطلب غير موجود';end if;
  if not public.can_manage_employee(v_request.employee_id) then raise exception 'غير مصرح لك بمراجعة طلبات هذا القسم';end if;
  if v_request.status<>'pending' then raise exception 'تمت مراجعة هذا الطلب من قبل';end if;
  if p_approve then
    select is_active into v_active from public.employees where id=v_request.employee_id for update;
    if not found or not v_active then raise exception 'لا يمكن اعتماد إجازة لموظف غير نشط';end if;
    select * into v_balance from public.employee_leave_balances
      where employee_id=v_request.employee_id and category_id=v_request.category_id for update;
    if not found then raise exception 'لا يوجد رصيد مُعد لهذا الموظف';end if;
    v_available:=v_balance.carryover+v_balance.accrued-v_balance.used;
    if v_available<v_request.days then raise exception 'الرصيد المتاح غير كافٍ';end if;
    update public.employee_leave_balances set used=used+v_request.days,updated_at=now() where id=v_balance.id;
    insert into public.leave_balance_transactions(employee_id,category_id,request_id,transaction_type,amount,note,created_by)
    values(v_request.employee_id,v_request.category_id,v_request.id,'usage',v_request.days,'خصم إجازة معتمدة',v_user);
  end if;
  update public.leave_requests set status=case when p_approve then 'approved' else 'rejected' end,
    decided_by=v_user,decided_at=now(),decision_note=nullif(btrim(p_note),'') where id=v_request.id;
end;
$$;
revoke all on function public.review_leave_request(uuid,boolean,text) from public,anon;
grant execute on function public.review_leave_request(uuid,boolean,text) to authenticated;
