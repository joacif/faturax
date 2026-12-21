-- Aplicar após schema.sql em uma base nova, ou após conciliar o esquema legado.
-- Qualquer inconsistência em vínculos ou duplicatas interrompe a migração.
begin;
alter table public.cards alter column user_id set default auth.uid();
alter table public.friends alter column user_id set default auth.uid();
alter table public.cards add unique(user_id,id), add check ("limit">0 and length(trim(name)) between 1 and 100) not valid;
alter table public.friends add unique(user_id,id), add check (length(trim(name)) between 1 and 100) not valid;
alter table public.purchases add column if not exists is_recurrent boolean;
alter table public.purchases add column ended_on date, add unique(user_id,id),
 add foreign key(user_id,card_id) references public.cards(user_id,id),
 add check(total_amount>0 and length(trim(description)) between 1 and 200 and installments_count<=60) not valid;
alter table public.installments add column user_id uuid default auth.uid(), add column historical boolean not null default false;
update public.installments i set user_id=p.user_id from public.purchases p where i.purchase_id=p.id;
alter table public.installments alter user_id set not null, add unique(user_id,id),
 add unique(purchase_id,installment_number), add check(amount>0) not valid,
 add foreign key(user_id,purchase_id) references public.purchases(user_id,id);
alter table public.installment_friends add column user_id uuid default auth.uid(),
 add column received numeric(12,2) default 0 not null;
update public.installment_friends f set user_id=i.user_id, received=case when f.status='paid' then f.amount else 0 end
 from public.installments i where i.id=f.installment_id;
alter table public.installment_friends alter user_id set not null,
 add foreign key(user_id,friend_id) references public.friends(user_id,id),
 add foreign key(user_id,installment_id) references public.installments(user_id,id),
 add unique(installment_id,friend_id), add check(amount>=0 and received between 0 and amount) not valid;
create index on public.purchases(user_id,card_id,purchase_date);
create index on public.installments(user_id,due_date);
create index on public.installment_friends(user_id,friend_id);
create table public.receipts(
 id uuid primary key, user_id uuid not null default auth.uid(), share_id uuid not null references public.installment_friends(id),
 delta numeric(12,2) not null check(delta<>0), created_at timestamptz not null default now());
create index on public.receipts(user_id,share_id);
alter table public.receipts enable row level security;
create policy own_receipts on public.receipts for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Usuários podem gerenciar parcelas" on public.installments;
drop policy if exists "Usuários podem gerenciar rateios" on public.installment_friends;
create policy own_installments_read on public.installments for select to authenticated using (user_id=(select auth.uid()));
create policy own_shares_read on public.installment_friends for select to authenticated using (user_id=(select auth.uid()));
create schema if not exists fx_private;
revoke all on schema fx_private from public, anon;
grant usage on schema fx_private to authenticated;
create function fx_private.verified() returns boolean stable language sql security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2',false) or not exists (
 select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'
 );
$$;
revoke all on function fx_private.verified() from public,anon;
grant execute on function fx_private.verified() to authenticated;
do $$
declare t text;
begin
 foreach t in array array['cards','friends','purchases','installments','installment_friends','receipts'] loop
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy owner_guard on public.%I as restrictive to authenticated using(user_id=(select auth.uid()) and (select fx_private.verified())) with check(user_id=(select auth.uid()) and (select fx_private.verified()))',t);
 end loop;
end $$;
grant insert,update on public.cards,public.friends to authenticated;
-- As operações abaixo são as únicas escritas permitidas nos lançamentos.
create function fx_private.fx_write(op text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k uuid:=(payload->>'id')::uuid;
 p public.purchases; s public.installment_friends; item jsonb; part jsonb;
 inst uuid; total numeric:=0; subtotal numeric; val numeric(12,2); n int:=0;
begin
 if not fx_private.verified() or u is null or k is null then raise exception 'Sessão ou referência inválida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
 if op='purchase' then
  if exists(select 1 from public.purchases where user_id=u and id=k) then return; end if;
  insert into public.purchases(id,user_id,card_id,description,total_amount,installments_count,purchase_date,category,is_recurrent)
   values(k,u,(payload->>'card_id')::uuid,payload->>'description',(payload->>'total_amount')::numeric,
   (payload->>'installments_count')::int,(payload->>'purchase_date')::date,payload->>'category',(payload->>'is_recurrent')::boolean) returning * into p;
  if p.is_recurrent is null or (p.is_recurrent and p.installments_count<>60) or (not p.is_recurrent and p.installments_count>24) then raise exception 'Prazo inválido'; end if;
  for item in select * from jsonb_array_elements(payload->'items') loop
   n:=n+1; subtotal:=0; val:=(item->>'amount')::numeric;
   if n>p.installments_count or (p.is_recurrent and val<>p.total_amount) or (item->>'due_date')::date<p.purchase_date then raise exception 'Parcela inválida'; end if;
   total:=total+val;
   insert into public.installments(user_id,purchase_id,installment_number,amount,due_date,historical)
    values(u,k,n,val,(item->>'due_date')::date,coalesce((item->>'historical')::boolean,false)) returning id into inst;
   for part in select * from jsonb_array_elements(item->'shares') loop
    subtotal:=subtotal+round((part->>'amount')::numeric,2);
    insert into public.installment_friends(user_id,installment_id,friend_id,amount)
     values(u,inst,(part->>'friend_id')::uuid,(part->>'amount')::numeric);
   end loop;
   if subtotal>val then raise exception 'Rateio inválido'; end if;
  end loop;
  if n<>p.installments_count or (not p.is_recurrent and total<>p.total_amount) then raise exception 'Soma inválida'; end if;
 elsif op='receipt' then
  if exists(select 1 from public.receipts where user_id=u and id=k) then return; end if;
  select * into strict s from public.installment_friends where user_id=u and installment_id in (select id from public.installments where user_id=u and not historical) and id=(payload->>'share_id')::uuid for update;
  val:=(payload->>'delta')::numeric;
  if s.received is distinct from (payload->>'previous')::numeric then raise exception 'Saldo mudou'; end if;
  insert into public.receipts(id,user_id,share_id,delta) values(k,u,s.id,val);
  update public.installment_friends set received=received+val,status=case when received+val=amount then 'paid' else 'pending' end where id=s.id and user_id=u;
 elsif op='bank' then
  update public.installments set status=payload->>'status' where user_id=u and not historical and id in
   (select value::uuid from jsonb_array_elements_text(payload->'ids'));
  if not found then raise exception 'Parcela indisponível'; end if;
 elsif op='end' then
  update public.purchases set ended_on=current_date where id=k and user_id=u and ended_on is null and (is_recurrent or (is_recurrent is null and description like '% [Recorrente]'));
  if not found then raise exception 'Série indisponível'; end if;
  delete from public.installments i where i.user_id=u and i.purchase_id=k and i.status='pending' and i.due_date>=date_trunc('month',timezone('America/Sao_Paulo',now()))+interval '1 month'
   and not exists(select from public.installment_friends f where f.installment_id=i.id and (f.received>0 or exists(select from public.receipts r where r.share_id=f.id)));
 elsif op='remove' then
  delete from public.purchases p where p.user_id=u and p.id=k and not exists(
   select from public.installments i left join public.installment_friends f on f.installment_id=i.id
   where i.purchase_id=k and (i.status='paid' or f.received>0));
  if not found then raise exception 'Histórico protegido'; end if;
 elsif op='card' then
  delete from public.cards where user_id=u and id=k and not exists(select from public.purchases where card_id=k);
  if not found then raise exception 'Cartão em uso'; end if;
 elsif op='friend' then
  delete from public.friends where user_id=u and id=k and not exists(select from public.installment_friends where friend_id=k);
  if not found then raise exception 'Pessoa em uso'; end if;
 else raise exception 'Operação inválida';
 end if;
end $$;
revoke all on function fx_private.fx_write(text,jsonb) from public,anon;
grant execute on function fx_private.fx_write(text,jsonb) to authenticated;
create function public.fx_write(op text,payload jsonb) returns void language sql security invoker set search_path='' as $$
 select fx_private.fx_write(op,payload);
$$;
revoke all on function public.fx_write(text,jsonb) from public,anon;
grant execute on function public.fx_write(text,jsonb) to authenticated;
commit;
