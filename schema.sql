-- 在 Supabase → SQL Editor 整段貼上執行
create table if not exists roster (
  name text primary key,
  note text
);
create table if not exists daily_reports (
  report_date date primary key,
  raw_text text not null,
  updated_at timestamptz default now()
);
create table if not exists daily_entries (
  id bigserial primary key,
  report_date date not null references daily_reports(report_date) on delete cascade,
  trade text not null,
  location text,
  declared int,
  name text not null
);
create index if not exists daily_entries_date_idx on daily_entries(report_date);

alter table roster        enable row level security;
alter table daily_reports enable row level security;
alter table daily_entries enable row level security;

-- 只有「登入的人」能讀寫；未登入（只拿到 anon key）什麼都看不到
drop policy if exists p_roster on roster;
drop policy if exists p_reports on daily_reports;
drop policy if exists p_entries on daily_entries;
create policy p_roster  on roster        for all to authenticated using (true) with check (true);
create policy p_reports on daily_reports for all to authenticated using (true) with check (true);
create policy p_entries on daily_entries for all to authenticated using (true) with check (true);

-- 一次存一天（同一天重存會覆蓋），整段在同一個交易裡
create or replace function save_day(p_date date, p_raw text, p_entries jsonb)
returns void language plpgsql security invoker as $$
begin
  insert into daily_reports(report_date, raw_text, updated_at) values (p_date, p_raw, now())
  on conflict (report_date) do update set raw_text = excluded.raw_text, updated_at = now();
  delete from daily_entries where report_date = p_date;
  insert into daily_entries(report_date, trade, location, declared, name)
  select p_date, e->>'trade', e->>'location', nullif(e->>'declared','')::int, e->>'name'
  from jsonb_array_elements(p_entries) e;
end $$;

grant usage on schema public to authenticated;
grant select, insert, update, delete on roster, daily_reports, daily_entries to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function save_day(date, text, jsonb) to authenticated;
