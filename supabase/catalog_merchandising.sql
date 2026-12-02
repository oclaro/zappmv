alter table public.products
  add column created_at timestamptz not null default now(),
  add column regular_price numeric(9,2),
  add constraint products_regular_price_check check (regular_price is null or regular_price > price);

create function public.save_product_pricing(p_id integer,p_price numeric,p_stock integer,p_regular_price numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.my_role() in ('admin','superadmin'),false) then raise exception 'Admin access required'; end if;
  if p_price is null or p_price < 0.01 or p_price > 9999999.99 or p_stock is null or p_stock < 0 then raise exception 'Invalid price or stock'; end if;
  if p_regular_price is not null and (round(p_regular_price,2) <= round(p_price,2) or p_regular_price > 9999999.99) then
    raise exception 'Regular price must be higher than the current price';
  end if;
  update public.products set price=p_price,stock=p_stock,regular_price=p_regular_price where id=p_id;
  if not found then raise exception 'Product not found'; end if;
end $$;

revoke all on function public.save_product_pricing(integer,numeric,integer,numeric) from public,anon,authenticated;
grant execute on function public.save_product_pricing(integer,numeric,integer,numeric) to authenticated;

create or replace function public.update_inventory(p_id integer,p_price numeric,p_stock integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.my_role() in ('admin','superadmin'),false) then raise exception 'Admin access required'; end if;
  if p_price is null or p_price < 0.01 or p_price > 9999999.99 or p_stock is null or p_stock < 0 then raise exception 'Invalid price or stock'; end if;
  update public.products set price=p_price,stock=p_stock,
    regular_price=case when regular_price > round(p_price,2) then regular_price end
    where id=p_id;
  if not found then raise exception 'Product not found'; end if;
end $$;

