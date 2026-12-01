-- 017: the day's readings, for the map's "Mai evangélium" line.
--  * daily_readings: one row per day: the day's liturgical name ("Advent 1. vasárnapja", "Szent András apostol – Ü"),
--    the references of its readings in order (first reading, psalm, second reading if any, Gospel), the Gospel's
--    reference on its own, and the link to that day's page on igenaptar.katolikus.hu.
--    Only names, references and the link: never the Bible text (the Hungarian lectionary is under copyright).
--  * Anyone may read it (the map reads today and the next 7 days). Nobody writes it directly: the daily import
--    (scripts/import-readings.mjs, secret key) calls import_daily_readings(), which upserts by day.
-- Safe to run twice.

-- Each reading reference: 1–80 characters, at most 12 of them.
create or replace function public.daily_readings_ok(r text[]) returns boolean
language sql immutable set search_path = public as $$
  select r is not null and coalesce(array_length(r, 1), 0) <= 12
    and not exists (select 1 from unnest(r) x where x is null or char_length(x) not between 1 and 80);
$$;

create table if not exists public.daily_readings (
  day        date primary key,
  day_name   text not null,
  readings   text[] not null default '{}',
  gospel     text,
  url        text,
  fetched_at timestamptz default now()
);
alter table public.daily_readings drop constraint if exists daily_readings_check;
alter table public.daily_readings add constraint daily_readings_check check (
  char_length(day_name) between 1 and 200
  and public.daily_readings_ok(readings)
  and (gospel is null or char_length(gospel) between 1 and 60)
  and (url is null or (url ~ '^https://' and char_length(url) <= 300)));

alter table public.daily_readings enable row level security;
drop policy if exists "daily_readings public read" on public.daily_readings;
create policy "daily_readings public read" on public.daily_readings for select to anon, authenticated using (true);
revoke all on public.daily_readings from anon, authenticated;
grant select on public.daily_readings to anon, authenticated;
grant all on public.daily_readings to service_role;

-- Readings import (secret key only). rows: [{day: "YYYY-MM-DD", day_name, readings: [..], gospel, url}]; a day already
-- there is replaced. Returns the number of days written.
create or replace function public.import_daily_readings(rows jsonb) returns integer
language sql security invoker set search_path = public as $$
  with x as (
    select distinct on ((r->>'day')::date)
      (r->>'day')::date as day,
      r->>'day_name' as day_name,
      coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(r->'readings') = 'array' then r->'readings' else '[]'::jsonb end)), '{}') as readings,
      nullif(r->>'gospel', '') as gospel,
      nullif(r->>'url', '') as url
    from jsonb_array_elements(case when jsonb_typeof(rows) = 'array' then rows else '[]'::jsonb end) r
    order by (r->>'day')::date),
  u as (
    insert into public.daily_readings as d (day, day_name, readings, gospel, url, fetched_at)
    select day, day_name, readings, gospel, url, now() from x
    on conflict (day) do update set day_name = excluded.day_name, readings = excluded.readings, gospel = excluded.gospel,
      url = excluded.url, fetched_at = now()
    returning 1)
  select count(*)::int from u;
$$;
revoke execute on function public.import_daily_readings(jsonb) from public, anon, authenticated;
grant execute on function public.import_daily_readings(jsonb) to service_role;
