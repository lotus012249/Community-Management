# 每日出勤記錄網站

## 一次性設定
1. Supabase → SQL Editor：貼上 `schema.sql` 全部內容執行。
2. Supabase → Authentication → Providers → Email：**關閉「Allow new users to sign up」**（只讓你手動建立的帳號能登入）。
   Authentication → Users → Add user：建立你和同事的帳號。
3. Supabase → Project Settings → API：把 Project URL 與 anon public key 填進 `config.js`（不要用 service_role key）。
4. 把整個資料夾推上 GitHub，Settings → Pages → 選 main 分支部署。
5. Supabase → Authentication → URL Configuration：Site URL 填你的 GitHub Pages 網址。

## 每天使用
貼訊息 → 解析 → 處理提醒（人數不符、名單外名字/疑似打錯）→ 確認存檔。月底在③匯出 Excel。
