-- Схема базы «Медиа-биржа Грозный».
-- Выполнить целиком: Supabase → SQL Editor → New query → Run.
-- Скрипт можно запускать повторно.

-- ---------- Таблицы ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  role text not null check (role in ('customer', 'performer')),
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (category in ('shooting', 'editing', 'design', 'smm')),
  title text not null check (char_length(title) between 5 and 100),
  description text not null check (char_length(description) between 10 and 2000),
  budget integer not null check (budget >= 0),
  deadline date,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.bids (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  performer_id uuid not null references public.profiles (id) on delete cascade,
  price integer not null check (price > 0),
  message text not null check (char_length(message) between 5 and 1000),
  contact text not null check (char_length(contact) between 3 and 100),
  created_at timestamptz not null default now(),
  unique (order_id, performer_id)
);

create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists bids_order_idx on public.bids (order_id);
create index if not exists bids_performer_idx on public.bids (performer_id);

-- ---------- Профиль создаётся автоматически при регистрации ----------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), 'Без имени'),
    case when new.raw_user_meta_data ->> 'role' = 'performer' then 'performer' else 'customer' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Права доступа (RLS) ----------

alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.bids enable row level security;

-- Профили: имя и роль видны вошедшим пользователям. Изменять профиль нельзя.
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles
  for select to authenticated using (true);

-- Заказы: лента открыта всем (в заказе нет контактов).
drop policy if exists "orders_read" on public.orders;
create policy "orders_read" on public.orders
  for select to anon, authenticated using (true);

-- Создать заказ может только заказчик, и только от своего имени.
drop policy if exists "orders_insert" on public.orders;
create policy "orders_insert" on public.orders
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'customer'
    )
  );

-- Менять заказ (закрывать) может только его автор.
drop policy if exists "orders_update_own" on public.orders;
create policy "orders_update_own" on public.orders
  for update to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- Отклики видят только автор заказа и сам исполнитель.
drop policy if exists "bids_read" on public.bids;
create policy "bids_read" on public.bids
  for select to authenticated
  using (
    performer_id = (select auth.uid())
    or exists (
      select 1 from public.orders o
      where o.id = bids.order_id and o.customer_id = (select auth.uid())
    )
  );

-- Откликнуться может только исполнитель, на открытый заказ.
drop policy if exists "bids_insert" on public.bids;
create policy "bids_insert" on public.bids
  for insert to authenticated
  with check (
    performer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'performer'
    )
    and exists (
      select 1 from public.orders o
      where o.id = bids.order_id and o.status = 'open'
    )
  );

-- Исполнитель может отозвать свой отклик.
drop policy if exists "bids_delete_own" on public.bids;
create policy "bids_delete_own" on public.bids
  for delete to authenticated
  using (performer_id = (select auth.uid()));

-- Права доступа к таблицам (доступ к строкам по-прежнему ограничен RLS)
grant usage on schema public to anon, authenticated;

grant select on public.orders to anon, authenticated;
grant insert, update on public.orders to authenticated;

grant select, insert, delete on public.bids to authenticated;

grant select on public.profiles to authenticated;
grant select (id, name) on public.profiles to anon;

-- Имя автора заказа видно в ленте и без входа
drop policy if exists "profiles_read_anon" on public.profiles;
create policy "profiles_read_anon" on public.profiles
  for select to anon using (true);
