-- 免登入版：讓「不用登入」的網頁也能讀寫這三張表（在 Supabase SQL Editor 執行）
grant usage on schema public to anon;
grant select, insert, update, delete on roster, daily_reports, daily_entries to anon;
grant usage, select on all sequences in schema public to anon;
grant execute on function save_day(date, text, jsonb) to anon;

drop policy if exists p_roster_anon  on roster;
drop policy if exists p_reports_anon on daily_reports;
drop policy if exists p_entries_anon on daily_entries;
create policy p_roster_anon  on roster        for all to anon using (true) with check (true);
create policy p_reports_anon on daily_reports for all to anon using (true) with check (true);
create policy p_entries_anon on daily_entries for all to anon using (true) with check (true);

-- 防亂灌：限制長度（避免有人塞超大資料）
alter table roster        drop constraint if exists c_roster_len;
alter table roster        add  constraint c_roster_len check (char_length(name) <= 20);
alter table daily_reports drop constraint if exists c_raw_len;
alter table daily_reports add  constraint c_raw_len check (char_length(raw_text) <= 20000);
alter table daily_entries drop constraint if exists c_entry_len;
alter table daily_entries add  constraint c_entry_len check (char_length(name) <= 20 and char_length(trade) <= 30 and coalesce(char_length(location),0) <= 60);
