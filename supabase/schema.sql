-- ============================================================
--  نظام محل الطاقة الشمسية — قاعدة بيانات المزامنة (Supabase)
--  يُنفَّذ مرة واحدة: Supabase ← SQL Editor ← لصق ← Run
-- ============================================================

-- المحل، وأعضاؤه (حسابات Supabase Auth المسموح لها برؤية بياناته)
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.shop_members (
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
-- الأجهزة: لكل جهاز حرف ثابت يدخل في ترقيم فواتيره (1A-0001، 1B-0001 ...)
create table if not exists public.devices (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  letter text not null,
  label text,
  created_at timestamptz not null default now(),
  last_seen timestamptz,
  unique (shop_id, letter)
);
-- كل سجلات التطبيق في جدول واحد: (المحل، المخزن المحلي، المعرّف) ← بيانات JSON
create sequence if not exists public.records_seq;
create table if not exists public.records (
  shop_id uuid not null references public.shops(id) on delete cascade,
  store text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null,
  device_id text,
  seq bigint not null default nextval('public.records_seq'),
  server_at timestamptz not null default now(),
  primary key (shop_id, store, id)
);
create index if not exists records_shop_seq on public.records (shop_id, seq);

-- كل كتابة تأخذ رقماً تسلسلياً جديداً (مؤشر السحب)، والأحدث يفوز عند التعارض
create or replace function public.records_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null; -- نسخة أقدم من الموجودة: تُتجاهل
  end if;
  new.seq := nextval('public.records_seq');
  new.server_at := now();
  return new;
end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

-- صلاحيات الصفوف: لا يرى أحد إلا بيانات محله
create or replace function public.is_member(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_members where shop_id = p_shop and user_id = auth.uid());
$$;
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.devices enable row level security;
alter table public.records enable row level security;

drop policy if exists shops_read on public.shops;
create policy shops_read on public.shops for select to authenticated using (public.is_member(id));
drop policy if exists members_read on public.shop_members;
create policy members_read on public.shop_members for select to authenticated using (user_id = (select auth.uid()) or public.is_member(shop_id));
drop policy if exists devices_rw on public.devices;
create policy devices_rw on public.devices for all to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id));
drop policy if exists records_rw on public.records;
create policy records_rw on public.records for all to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id));

-- إنشاء المحل لأول مرة: يصبح الحساب الحالي مالكه
create or replace function public.create_shop(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select shop_id into v from public.shop_members where user_id = auth.uid() limit 1;
  if v is not null then return v; end if;
  insert into public.shops(name) values (coalesce(nullif(trim(p_name), ''), 'المحل')) returning id into v;
  insert into public.shop_members(shop_id, user_id, role) values (v, auth.uid(), 'owner');
  return v;
end $$;

-- تسجيل جهاز وإعطاؤه حرفاً (يحتفظ بحرفه السابق إن كان متاحاً)
create or replace function public.register_device(p_shop uuid, p_device uuid, p_label text, p_prefer text)
returns text language plpgsql security definer set search_path = public as $$
declare l text; c text;
begin
  if not public.is_member(p_shop) then raise exception 'not a member'; end if;
  perform pg_advisory_xact_lock(hashtext(p_shop::text));
  select letter into l from public.devices where id = p_device and shop_id = p_shop;
  if l is not null then
    update public.devices set last_seen = now(), label = coalesce(p_label, label) where id = p_device;
    return l;
  end if;
  if p_prefer ~ '^[A-Z]$' and not exists (select 1 from public.devices where shop_id = p_shop and letter = p_prefer) then
    l := p_prefer;
  else
    foreach c in array string_to_array('A,B,C,D,E,F,G,H,J,K,L,M,N,P,Q,R,S,T,U,V,W,X,Y,Z', ',') loop
      if not exists (select 1 from public.devices where shop_id = p_shop and letter = c) then l := c; exit; end if;
    end loop;
  end if;
  if l is null then raise exception 'no free device letter'; end if;
  insert into public.devices(id, shop_id, letter, label, last_seen) values (p_device, p_shop, l, p_label, now());
  return l;
end $$;

revoke all on function public.create_shop(text) from public, anon;
revoke all on function public.register_device(uuid, uuid, text, text) from public, anon;
grant execute on function public.create_shop(text) to authenticated;
grant execute on function public.register_device(uuid, uuid, text, text) to authenticated;
revoke all on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;

-- صور الإيصالات: مجلد لكل محل داخل حاوية خاصة
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict (id) do nothing;
drop policy if exists receipts_rw on storage.objects;
create policy receipts_rw on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));

-- الصلاحيات الأساسية للمستخدم المسجّل (الصفوف نفسها محمية بسياسات RLS أعلاه)
grant select on public.shops, public.shop_members to authenticated;
grant select, insert, update, delete on public.devices, public.records to authenticated;
grant usage, select on sequence public.records_seq to authenticated;
revoke all on public.shops, public.shop_members, public.devices, public.records from anon;
