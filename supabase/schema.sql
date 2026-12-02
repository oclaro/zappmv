
begin;
create type public.app_role as enum ('customer','picker','driver','admin','superadmin');
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  role public.app_role not null default 'customer'
);
create table public.products (
  id integer generated always as identity primary key,
  name text not null, category text not null, unit text not null, icon text not null,
  price numeric(9,2) not null check (price > 0),
  stock integer not null check (stock >= 0)
);
create table public.settings (
  id integer primary key check (id = 1),
  fee numeric(9,2) not null check (fee >= 0)
);
create table public.orders (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.profiles,
  request_id uuid not null, unique(customer_id, request_id),
  picker_id uuid references public.profiles,
  driver_id uuid references public.profiles,
  name text not null, phone text not null, address text not null, ward text not null,
  items jsonb not null, fee numeric not null, total numeric not null,
  status integer not null default 0 check (status between 0 and 4),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.settings enable row level security;
alter table public.orders enable row level security;
revoke all on public.profiles, public.products, public.settings, public.orders from public, anon, authenticated;
grant select on public.products, public.settings to anon, authenticated;
grant select on public.profiles to authenticated;
create policy own_profile on public.profiles for select to authenticated using (id = auth.uid());
create policy public_products on public.products for select to anon, authenticated using (true);
create policy public_settings on public.settings for select to anon, authenticated using (true);

create function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id,email) values (new.id,coalesce(new.email,'')) 
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create trigger sync_zappmv_profile after insert or update of email on auth.users for each row execute function public.create_profile();
insert into public.profiles(id,email) select id,coalesce(email,'') from auth.users on conflict do nothing;

create function public.my_role() returns public.app_role language sql security definer set search_path = '' stable as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.place_order(p_request uuid,p_cart jsonb,p_name text,p_phone text,p_address text,p_ward text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  entry record;
  item public.products;
  quantity integer;
  basket jsonb := '[]';
  total numeric := 0;
  delivery numeric;
  order_id bigint;
begin
  if public.my_role() is distinct from 'customer' then raise exception 'Customer account required'; end if;
  if p_request is null then raise exception 'Invalid checkout request'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request::text,0));
  select id into order_id from public.orders where customer_id = auth.uid() and request_id = p_request;
  if found then return order_id; end if;
  if jsonb_typeof(p_cart) is distinct from 'object' then raise exception 'Invalid basket'; end if;
  if p_cart = '{}' or (select count(*) from jsonb_each(p_cart)) > 100 then raise exception 'Invalid basket'; end if;
  if not coalesce(length(trim(p_name)) between 1 and 80 and length(trim(p_address)) between 1 and 160
    and p_phone ~ '^[+0-9 ()-]{7,20}$' and length(regexp_replace(p_phone,'[^0-9]','','g')) >= 7
    and p_ward in ('Henveiru','Galolhu','Machchangolhi','Maafannu'),false)
  then raise exception 'Enter a valid Malé delivery address and phone'; end if;
  select fee into strict delivery from public.settings where id=1;
  for entry in select key, value from jsonb_each_text(p_cart) order by key loop
    if not coalesce(entry.key ~ '^[1-9][0-9]{0,8}$' and entry.value ~ '^[1-9][0-9]{0,5}$',false) then raise exception 'Invalid quantity'; end if;
    quantity := entry.value::integer;
    select * into item from public.products where id=entry.key::integer for update;
    if not found or quantity > item.stock then raise exception 'Some items are out of stock. Refresh your basket.'; end if;
    update public.products set stock=stock-quantity where id=item.id;
    basket := basket || jsonb_build_object('id',item.id,'name',item.name,'unit',item.unit,'price',item.price,'qty',quantity);
    total := total + item.price*quantity;
  end loop;
  insert into public.orders(customer_id,request_id,name,phone,address,ward,items,fee,total)
  values(auth.uid(),p_request,trim(p_name),trim(p_phone),trim(p_address),p_ward,basket,delivery,total+delivery)
  returning id into order_id;
  return order_id;
end $$;

create function public.list_orders() returns setof jsonb language plpgsql security definer set search_path = '' stable as $$
declare
  acting_role public.app_role := public.my_role();
begin
  return query
    select jsonb_build_object('id',o.id,'items',o.items,'total',o.total,'status',o.status,'created_at',o.created_at)
      || case when acting_role = 'picker' or (acting_role = 'driver' and o.driver_id is null)
         then '{}'::jsonb else jsonb_build_object('name',o.name,'phone',o.phone,'ward',o.ward,'address',o.address) end
    from public.orders o
    where (acting_role='customer' and o.customer_id=auth.uid())
       or (acting_role='picker' and (o.status=0 or (o.status=1 and o.picker_id=auth.uid())))
       or (acting_role='driver' and (o.status=2 or (o.status=3 and o.driver_id=auth.uid())))
       or acting_role in ('admin','superadmin')
    order by o.id desc;
end $$;

create function public.advance_order(p_id bigint,p_status integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  acting_role public.app_role := public.my_role();
begin
  update public.orders
  set status=status+1,
      picker_id=case when status=0 then auth.uid() else picker_id end,
      driver_id=case when status=2 then auth.uid() else driver_id end
  where id=p_id and status=p_status and (
    (acting_role='picker' and (status=0 or (status=1 and picker_id=auth.uid())))
    or (acting_role='driver' and (status=2 or (status=3 and driver_id=auth.uid())))
  );
  if not found then raise exception 'Order has changed or is assigned to another worker'; end if;
end $$;

create function public.update_inventory(p_id integer,p_price numeric,p_stock integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.my_role() in ('admin','superadmin'),false) then raise exception 'Admin access required'; end if;
  if p_price is null or p_price <= 0 or p_price > 9999999.99 or p_stock is null or p_stock < 0 then raise exception 'Invalid price or stock'; end if;
  update public.products set price=p_price,stock=p_stock where id=p_id;
  if not found then raise exception 'Product not found'; end if;
end $$;

create function public.list_team() returns table(id uuid,email text,role public.app_role)
language sql security definer set search_path = '' stable as $$
  select p.id,p.email,p.role from public.profiles p where public.my_role()='superadmin' order by p.email
$$;
create function public.set_role(p_id uuid,p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise exception 'Superadmin access required'; end if;
  if p_id=auth.uid() then raise exception 'You cannot change your own role'; end if;
  update public.profiles set role=p_role where id=p_id;
  if not found then raise exception 'Account not found'; end if;
end $$;
create function public.set_fee(p_fee numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise exception 'Superadmin access required'; end if;
  if p_fee is null or p_fee < 0 or p_fee > 9999999.99 then raise exception 'Invalid delivery fee'; end if;
  update public.settings set fee=p_fee where id=1;
end $$;
revoke execute on function public.create_profile(),public.my_role(),public.place_order(uuid,jsonb,text,text,text,text),
  public.list_orders(),public.advance_order(bigint,integer),public.update_inventory(integer,numeric,integer),
  public.list_team(),public.set_role(uuid,public.app_role),public.set_fee(numeric)
  from public,anon,authenticated;
grant execute on function public.place_order(uuid,jsonb,text,text,text,text),public.list_orders(),
  public.advance_order(bigint,integer),public.update_inventory(integer,numeric,integer),
  public.list_team(),public.set_role(uuid,public.app_role),public.set_fee(numeric) to authenticated;

insert into public.settings values (1,15);
insert into public.products(name,category,unit,price,stock,icon) values
('Bananas','Produce','500 g',24,20,'🍌'),('Tomatoes','Produce','500 g',22,16,'🍅'),
('Fresh eggs','Dairy & eggs','6 pcs',34,18,'🥚'),('Whole milk','Dairy & eggs','1 L',29,18,'🥛'),
('Jasmine rice','Pantry','1 kg',39,15,'🍚'),('Canned tuna','Pantry','185 g',25,24,'🐟'),
('Young coconut','Drinks','1 pc',18,18,'🥥'),('Mango juice','Drinks','1 L',32,14,'🧃');
commit;

