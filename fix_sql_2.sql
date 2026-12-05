-- 在 Supabase SQL Editor 執行（修「permission denied for table roster」＋新增「位置」欄位）
grant usage on schema public to authenticated;
grant select, insert, update, delete on roster, daily_reports, daily_entries to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table daily_entries add column if not exists location text;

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
grant execute on function save_day(date, text, jsonb) to authenticated;
