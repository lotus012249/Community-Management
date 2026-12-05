"use strict";
const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG;
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let roster = [];       // 人員清單姓名
let parsed = null;     // 解析結果 {entries:[{trade,declared,name}], groups:[...]}

// ---------- 小工具（一律用 textContent，避免 XSS）----------
function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function msg(box, text, cls) { box.replaceChildren(el("div", text, cls)); }
function lev(a, b) { // 編輯距離
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[m][n];
}
const today = () => { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); };

// ---------- 登入 ----------
async function refreshAuth() {
  const { data } = await sb.auth.getSession();
  const ok = !!data.session;
  $("loginBox").classList.toggle("hidden", ok);
  $("app").classList.toggle("hidden", !ok);
  $("logout").hidden = !ok;
  $("who").textContent = ok ? data.session.user.email : "";
  if (ok) { await loadRoster(); }
}
$("loginBtn").onclick = async () => {
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pw").value });
  if (error) msg($("loginMsg"), "登入失敗，請確認帳號密碼", "err"); else { $("pw").value = ""; refreshAuth(); }
};
$("logout").onclick = async () => { await sb.auth.signOut(); refreshAuth(); };

// ---------- 人員清單 ----------
async function loadRoster() {
  const { data, error } = await sb.from("roster").select("name").order("name");
  if (error) { msg($("rosterBox"), "讀取人員清單失敗：" + error.message, "err"); return; }
  roster = data.map(r => r.name);
  const box = $("rosterBox"); box.replaceChildren();
  if (!roster.length) box.append(el("div", "清單是空的，請先新增（或解析後從提醒一鍵加入）。", "warn"));
  for (const n of roster) {
    const chip = el("span", n + " "); chip.style.cssText = "display:inline-block;background:#e3e8ee;border-radius:12px;padding:2px 4px 2px 10px;margin:2px";
    const x = el("button", "×", "sec sm"); x.title = "移除";
    x.onclick = async () => { if (!confirm("從人員清單移除「" + n + "」？（已存的歷史記錄不受影響）")) return;
      const { error } = await sb.from("roster").delete().eq("name", n); if (error) alert(error.message); else loadRoster(); };
    chip.append(x); box.append(chip);
  }
}
async function addRoster(name) {
  name = name.trim(); if (!name) return;
  const { error } = await sb.from("roster").upsert({ name });
  if (error) alert("新增失敗：" + error.message); else await loadRoster();
}
$("addName").onclick = async () => { await addRoster($("newName").value); $("newName").value = ""; };

// ---------- 解析訊息 ----------
// 標題行：「安裝燈槽 ×5人」「配管 x3 人」「配管*3」；其後（到下一個標題行或空行前）的行都是名字
const HEAD = /^\s*(.+?)\s*[×xX＊*✕]\s*(\d+)\s*(?:人|位|名)?\s*[:：]?\s*(.*)$/;
function parseText(text) {
  const rosterSet = new Set(roster);
  const groups = []; let cur = null;
  for (const line0 of text.replace(/\r/g, "").split("\n")) {
    const line = line0.trim();
    if (!line) { cur = null; continue; }
    const m = line.match(HEAD);
    if (m) { cur = { trade: m[1].trim(), declared: parseInt(m[2], 10), names: [] }; groups.push(cur); if (m[3]) addNames(cur, m[3], rosterSet); continue; }
    if (cur) addNames(cur, line, rosterSet);
  }
  return groups;
}
function addNames(g, s, rosterSet) {
  const toks = s.split(/[\s,，、;；]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) { // 名字中間有空格（如「張 偉」）時，若相鄰兩段合起來在清單內就合併
    if (i + 1 < toks.length && rosterSet.has(toks[i] + " " + toks[i+1])) { g.names.push(toks[i] + " " + toks[i+1]); i++; }
    else g.names.push(toks[i]);
  }
}
function analyze(groups) {
  const rs = new Set(roster), seen = new Map(), issues = [];
  const unknown = [];
  for (const g of groups) {
    if (g.names.length !== g.declared) issues.push({ cls: "warn", text: `「${g.trade}」標示 ${g.declared} 人，但實際列出 ${g.names.length} 個名字` });
    for (const n of g.names) {
      if (seen.has(n)) issues.push({ cls: "warn", text: `「${n}」同一天重複出現（${seen.get(n)}、${g.trade}）`});
      else seen.set(n, g.trade);
      if (!rs.has(n) && !unknown.includes(n)) unknown.push(n);
    }
  }
  return { issues, unknown };
}
$("parseBtn").onclick = () => {
  const groups = parseText($("raw").value);
  const out = $("result"); out.replaceChildren();
  if (!groups.length) { out.append(el("div", "解析不到任何「工種 ×N人」格式的標題行，請檢查訊息。", "err")); parsed = null; return; }
  const { issues, unknown } = analyze(groups);
  parsed = { groups };
  for (const g of groups) out.append(el("div", `${g.trade}（標示 ${g.declared} 人）：${g.names.join("、") || "（無名字）"}`, "ok"));
  for (const i of issues) out.append(el("div", i.text, i.cls));
  if (unknown.length) {
    out.append(el("div", `以下 ${unknown.length} 個名字不在人員清單內：可能是新人（要更新人員資料），也可能是打錯字。`, "warn"));
    for (const n of unknown) {
      const near = roster.filter(r => lev(r, n) <= 1 && r !== n);
      const row = el("div", "", "row"); row.append(el("b", n));
      if (near.length) row.append(el("span", "→ 是不是：" + near.join("、") + "？"));
      const add = el("button", "加入人員清單", "sec sm"); add.onclick = async () => { await addRoster(n); $("parseBtn").click(); };
      row.append(add); out.append(row);
    }
  }
  const save = el("button", "確認存檔（同一天會覆蓋）"); save.onclick = saveDay;
  out.append(el("div", "")); out.append(save);
};
async function saveDay() {
  if (!parsed) return;
  const date = $("day").value; if (!date) { alert("請選日期"); return; }
  const entries = parsed.groups.flatMap(g => g.names.map(name => ({ trade: g.trade, declared: g.declared, name })));
  const { error } = await sb.rpc("save_day", { p_date: date, p_raw: $("raw").value, p_entries: entries });
  msg($("result"), error ? "存檔失敗：" + error.message : `已存檔：${date}，共 ${entries.length} 筆`, error ? "err" : "ok");
}
$("loadDay").onclick = async () => {
  const { data, error } = await sb.from("daily_reports").select("raw_text").eq("report_date", $("day").value).maybeSingle();
  if (error) msg($("result"), error.message, "err");
  else if (!data) msg($("result"), "這天還沒有資料", "warn");
  else { $("raw").value = data.raw_text; $("parseBtn").click(); }
};

// ---------- 月報表 / 匯出 ----------
let monthData = null;
async function fetchMonth() {
  const ym = $("month").value; if (!ym) { alert("請選月份"); return null; }
  const [y, m] = ym.split("-").map(Number);
  const first = `${ym}-01`, last = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  const { data, error } = await sb.from("daily_entries").select("report_date,trade,name").gte("report_date", first).lte("report_date", last).order("report_date").limit(20000);
  if (error) { msg($("monthBox"), error.message, "err"); return null; }
  monthData = { y, m, days: new Date(y, m, 0).getDate(), rows: data };
  return monthData;
}
function grid(md) {
  const people = new Map(); // name -> Set(day)
  for (const r of md.rows) { const d = +r.report_date.slice(8); if (!people.has(r.name)) people.set(r.name, new Set()); people.get(r.name).add(d); }
  const names = [...people.keys()].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const head = ["序", "姓名", ...Array.from({ length: md.days }, (_, i) => i + 1), "出勤天數"];
  const body = names.map((n, i) => [i + 1, n, ...Array.from({ length: md.days }, (_, k) => people.get(n).has(k + 1) ? "✓" : ""), people.get(n).size]);
  const dayCount = ["", "當日出勤人數", ...Array.from({ length: md.days }, (_, k) => names.filter(n => people.get(n).has(k + 1)).length), ""];
  return { head, body, dayCount };
}
$("showMonth").onclick = async () => {
  const md = await fetchMonth(); if (!md) return;
  const g = grid(md), t = document.createElement("table"), tr = document.createElement("tr");
  g.head.forEach(h => tr.append(el("th", h))); t.append(tr);
  [...g.body, g.dayCount].forEach(r => { const row = document.createElement("tr"); r.forEach(c => row.append(el("td", c))); t.append(row); });
  $("monthBox").replaceChildren(g.body.length ? t : el("div", "這個月沒有資料", "warn"));
};
$("exportBtn").onclick = async () => {
  const md = await fetchMonth(); if (!md) return;
  const g = grid(md), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([g.head, ...g.body, g.dayCount]), "每日統計");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["日期", "工種", "姓名"], ...md.rows.map(r => [r.report_date, r.trade, r.name])]), "明細");
  XLSX.writeFile(wb, `出勤記錄_${md.y}-${String(md.m).padStart(2, "0")}.xlsx`);
};

$("day").value = today();
$("month").value = today().slice(0, 7);
sb.auth.onAuthStateChange(() => {});
refreshAuth();
