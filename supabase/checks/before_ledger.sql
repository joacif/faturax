-- Executar no esquema legado antes da migração. Cada contagem deve ser zero.
select
 (select count(*) from public.purchases p left join public.cards c
   on c.id=p.card_id and c.user_id=p.user_id where c.id is null) as purchases_without_owned_card,
 (select count(*) from public.installments i left join public.purchases p
   on p.id=i.purchase_id where p.user_id is null) as missing_purchase,
 (select count(*) from public.installment_friends s
   left join public.installments i on i.id=s.installment_id
   left join public.purchases p on p.id=i.purchase_id
   left join public.friends f on f.id=s.friend_id and f.user_id=p.user_id
   where f.id is null) as missing_owned_friend,
 (select count(*) from (select 1 from public.installments group by purchase_id,installment_number having count(*)>1) d) as duplicate_installments,
 (select count(*) from (select 1 from public.installment_friends group by installment_id,friend_id having count(*)>1) d) as duplicate_shares,
 (select count(*) from (select 1 from public.installments i join public.installment_friends s on s.installment_id=i.id group by i.id,i.amount having sum(s.amount)>i.amount) d) as excess_shares,
 (select count(*) from public.installment_friends where amount<0 or amount>=10000000000) as invalid_share_amounts;
