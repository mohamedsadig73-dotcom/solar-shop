-- ============================================================
--  حماية البيانات في الخادم (الإصدار 2) — يُنفَّذ بعد schema.sql
--  Supabase ← SQL Editor ← لصق ← Run (آمن عند تكراره)
--
--  الفكرة: كل الأجهزة تدخل بحساب المحل نفسه، فلا يستطيع الخادم التمييز بين جوال المدير
--  وجوال الموظف. لذلك الحماية هنا تضمن أن لا شيء يضيع نهائياً مهما حدث من أي جهاز:
--   1) لا يستطيع أي جهاز حذف السجلات مباشرة.
--   2) كل نسخة سابقة من أي سجل تُحفظ تلقائياً في أرشيف لا تصل إليه الأجهزة إطلاقاً.
--   3) «بدء التشغيل الفعلي» صار دالة في الخادم تؤرشف كل شيء قبل المسح.
--   4) دالة استرجاع (من لوحة Supabase فقط) تعيد المحل كما كان في أي لحظة سابقة.
-- ============================================================

-- 1) أرشيف النسخ السابقة: لا سياسات RLS = لا قراءة ولا كتابة من التطبيق، فقط من لوحة Supabase
create table if not exists public.records_history (
  hid bigint generated always as identity primary key,
  shop_id uuid not null,
  store text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz,
  server_at timestamptz,          -- متى كُتبت هذه النسخة أصلاً
  device_id text,
  op text not null,               -- UPDATE أو DELETE
  replaced_at timestamptz not null default now(),
  replaced_by uuid
);
create index if not exists records_history_key on public.records_history (shop_id, store, id, replaced_at);
create index if not exists records_history_time on public.records_history (shop_id, replaced_at);
alter table public.records_history enable row level security;
revoke all on public.records_history from anon, authenticated;

create or replace function public.records_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data then return null; end if;
  insert into public.records_history (shop_id, store, id, data, updated_at, server_at, device_id, op, replaced_by)
  values (old.shop_id, old.store, old.id, old.data, old.updated_at, old.server_at, old.device_id, tg_op, auth.uid());
  return null;
end $$;
revoke all on function public.records_keep() from public, anon, authenticated;
drop trigger if exists records_keep on public.records;
create trigger records_keep after update or delete on public.records
  for each row execute function public.records_keep();

-- 2) لا حذف مباشر من التطبيق: قراءة وإضافة وتعديل فقط
drop policy if exists records_rw on public.records;
drop policy if exists records_read on public.records;
drop policy if exists records_insert on public.records;
drop policy if exists records_update on public.records;
create policy records_read on public.records for select to authenticated using (public.is_member(shop_id));
create policy records_insert on public.records for insert to authenticated with check (public.is_member(shop_id));
create policy records_update on public.records for update to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id));
revoke delete on public.records from authenticated;

drop policy if exists devices_rw on public.devices;
drop policy if exists devices_read on public.devices;
drop policy if exists devices_insert on public.devices;
drop policy if exists devices_update on public.devices;
create policy devices_read on public.devices for select to authenticated using (public.is_member(shop_id));
create policy devices_insert on public.devices for insert to authenticated with check (public.is_member(shop_id));
create policy devices_update on public.devices for update to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id));
revoke delete on public.devices from authenticated;

-- صور الإيصالات: رفع وقراءة واستبدال، بلا حذف
drop policy if exists receipts_rw on storage.objects;
drop policy if exists receipts_read on storage.objects;
drop policy if exists receipts_insert on storage.objects;
drop policy if exists receipts_update on storage.objects;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));

-- 3) «بدء التشغيل الفعلي»: المسح يتم في الخادم فقط، وكل سجل يُؤرشف قبل حذفه (عبر records_keep)
create or replace function public.reset_shop(p_shop uuid, p_epoch timestamptz)
returns bigint language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  if not public.is_member(p_shop) then raise exception 'not a member'; end if;
  perform pg_advisory_xact_lock(hashtext('reset:' || p_shop::text));
  delete from public.records where shop_id = p_shop;
  get diagnostics n = row_count;
  insert into public.records (shop_id, store, id, data, updated_at, device_id)
  values (p_shop, 'meta', 'reset', jsonb_build_object('id', 'reset', 'epoch', p_epoch), p_epoch, null);
  return n;
end $$;
revoke all on function public.reset_shop(uuid, timestamptz) from public, anon;
grant execute on function public.reset_shop(uuid, timestamptz) to authenticated;

-- 4) الاسترجاع (من لوحة Supabase فقط، غير متاح للتطبيق):
--    يعيد كل سجل تغيّر أو حُذف بعد p_at إلى حالته في تلك اللحظة، والأجهزة تسحب التصحيح في المزامنة التالية.
--    مثال:  select public.restore_shop_to('<shop_id>', '2026-12-20 10:00+03');
--    ملاحظة: السجلات التي أُنشئت لأول مرة بعد p_at تبقى كما هي.
create or replace function public.restore_shop_to(p_shop uuid, p_at timestamptz)
returns bigint language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  with firsts as (   -- أول نسخة استُبدلت بعد اللحظة المطلوبة = حالة السجل في تلك اللحظة
    select distinct on (store, id) store, id, data, server_at
    from public.records_history
    where shop_id = p_shop and replaced_at > p_at
    order by store, id, replaced_at, hid
  ), up as (
    insert into public.records (shop_id, store, id, data, updated_at, device_id)
    select p_shop, f.store, f.id, f.data, now(), 'restore'
    from firsts f
    where f.server_at <= p_at and not (f.store = 'meta' and f.id = 'reset')
    on conflict (shop_id, store, id) do update set data = excluded.data, updated_at = excluded.updated_at, device_id = 'restore'
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;
revoke all on function public.restore_shop_to(uuid, timestamptz) from public, anon, authenticated;
