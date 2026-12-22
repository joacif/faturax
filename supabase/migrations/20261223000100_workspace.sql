create table public.fx_settings(user_id uuid primary key, categories jsonb not null);
create table public.fx_history(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now(), action text not null, before_data jsonb, after_data jsonb);
create index fx_history_owner on public.fx_history(user_id,created_at);
alter table public.fx_settings enable row level security;
alter table public.fx_history enable row level security;
revoke all on public.fx_settings,public.fx_history from anon,public,authenticated;
grant select on public.fx_settings,public.fx_history to authenticated;
create policy settings_owner on public.fx_settings for select to authenticated using(user_id=(select auth.uid()) and (select fx_private.verified()));
create policy history_owner on public.fx_history for select to authenticated using(user_id=(select auth.uid()) and (select fx_private.verified()));

create function fx_private.manage(op text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k uuid:=(payload->>'id')::uuid; oldrow jsonb; newrow jsonb; data jsonb:=payload->'data'; pid uuid;
begin
 if u is null or k is null or not fx_private.verified() then raise exception 'Sessão inválida'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if exists(select from public.fx_history where user_id=u and id=k) then return; end if;
 if op='edit' then
  pid:=(data->>'id')::uuid;
  select to_jsonb(p) into strict oldrow from public.purchases p where user_id=u and id=pid for update;
  if (oldrow-'created_at') is distinct from ((payload->'previous')-'created_at') or oldrow->>'ended_on' is not null then raise exception 'Compra alterada';end if;
  if exists(select from public.installments i join public.installment_friends f on f.installment_id=i.id join public.receipts r on r.share_id=f.id where i.purchase_id=pid) then raise exception 'Histórico protegido';end if;
  perform fx_private.fx_write('remove',data);
  perform fx_private.fx_write('purchase',data);
  newrow:=data-'items';
 elsif op='categories' then
  select categories into oldrow from public.fx_settings where user_id=u;
  if coalesce(oldrow,'[]') is distinct from payload->'previous' then raise exception 'Categorias alteradas';end if;
  if payload->>'from' is not null then
    update public.purchases set category=payload->>'to' where user_id=u and category=payload->>'from';
  end if;
  newrow:=payload-'data'-'previous';
 elsif op='restore' then
  if exists(select from public.cards where user_id=u) or exists(select from public.friends where user_id=u) or exists(select from public.fx_settings where user_id=u) then raise exception 'Conta precisa estar vazia';end if;
  insert into public.cards(id,user_id,name,"limit",closing_day,due_day,color)
    select id,u,name,"limit",closing_day,due_day,color from jsonb_populate_recordset(null::public.cards,data->'cards');
  insert into public.friends(id,user_id,name) select id,u,name from jsonb_populate_recordset(null::public.friends,data->'friends');
  insert into public.purchases(id,user_id,card_id,description,total_amount,installments_count,purchase_date,category,is_recurrent,ended_on)
    select id,u,card_id,description,total_amount,installments_count,purchase_date,category,is_recurrent,ended_on from jsonb_populate_recordset(null::public.purchases,data->'purchases');
  insert into public.installments(id,user_id,purchase_id,installment_number,amount,due_date,status,historical)
    select id,u,purchase_id,installment_number,amount,due_date,status,coalesce(historical,false) from jsonb_populate_recordset(null::public.installments,data->'installments');
  insert into public.installment_friends(id,user_id,installment_id,friend_id,amount,status,received)
    select id,u,installment_id,friend_id,amount,status,coalesce(received,case when status='paid' then amount else 0 end) from jsonb_populate_recordset(null::public.installment_friends,data->'installment_friends');
  insert into public.receipts(id,user_id,share_id,delta,created_at)
    select id,u,share_id,delta,created_at from jsonb_populate_recordset(null::public.receipts,data->'receipts');
  if exists(select from public.receipts r where r.user_id=u and not exists(select from public.installment_friends f where f.user_id=u and f.id=r.share_id)) or exists(select from public.installments i join public.installment_friends f on f.installment_id=i.id where i.user_id=u group by i.id having sum(f.amount)>i.amount) then raise exception 'Backup inválido';end if;
  if exists(select from public.purchases p left join public.installments i on i.purchase_id=p.id where p.user_id=u group by p.id having (p.ended_on is null and count(i.id)<>p.installments_count) or (not p.is_recurrent and sum(i.amount)<>p.total_amount) or bool_or(i.due_date<p.purchase_date or i.installment_number>p.installments_count or (p.is_recurrent and i.amount<>p.total_amount))) then raise exception 'Parcelas inconsistentes';end if;
  newrow:=jsonb_build_object('description','Backup restaurado');
  data:=coalesce(data->'categories','[]');
 else raise exception 'Operação inválida'; end if;
 if op in ('categories','restore') then
  if jsonb_typeof(data)<>'array' or jsonb_array_length(data)>500 or exists(select from jsonb_array_elements(data) x where jsonb_typeof(x->'name') is distinct from 'string' or length(trim(x->>'name')) not between 1 and 40 or coalesce(x->>'color','') !~ '^#[0-9a-fA-F]{6}$' or jsonb_typeof(x->'icon') is distinct from 'string') then raise exception 'Categoria inválida';end if;
  insert into public.fx_settings values(u,data) on conflict(user_id) do update set categories=excluded.categories;
 end if;
 insert into public.fx_history(id,user_id,action,before_data,after_data) values(k,u,op,oldrow,newrow);
end $$;
revoke all on function fx_private.manage(text,jsonb) from public,anon;
grant execute on function fx_private.manage(text,jsonb) to authenticated;
create function public.fx_manage(op text,payload jsonb) returns void language sql security invoker set search_path='' as $$select fx_private.manage(op,payload)$$;
revoke all on function public.fx_manage(text,jsonb) from public,anon;
grant execute on function public.fx_manage(text,jsonb) to authenticated;
