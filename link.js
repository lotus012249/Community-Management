"use strict";
// ================= 純運算（不碰網頁，可單獨測試）=================
const lkNorm = (s) => String(s ?? "").replace(/\s+/g, "");
const lkPad = (n) => String(n).padStart(2, "0");
const lkHms = (sec) => { sec = Math.max(0, Math.min(86399, sec)); return `${lkPad(Math.floor(sec / 3600))}:${lkPad(Math.floor(sec / 60) % 60)}:${lkPad(sec % 60)}`; };
function lkParseTime(v, SSF) {
  if (v == null || v === "") return null;
  if (typeof v === "number") {
    const p = SSF && SSF.parse_date_code(v); if (!p) return null;
    return { day: `${p.y}-${lkPad(p.m)}-${lkPad(p.d)}`, sec: Math.min(86399, p.H * 3600 + p.M * 60 + Math.round(p.S)) };
  }
  const m = String(v).match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return { day: `${m[1]}-${lkPad(m[2])}-${lkPad(m[3])}`, sec: (+m[4]) * 3600 + (+m[5]) * 60 + (+(m[6] || 0)) };
}
// recs:[{day,sec,key,name,act,res,grp}]  names:[姓名]  msgs:[{report_date,trade,location,name}]
function lkCompute({ recs, names, msgs, ym, res }) {
  const [Y, M] = ym.split("-").map(Number), days = new Date(Y, M, 0).getDate();
  const idx = new Map(), people = [];
  for (const n of names) { const k = lkNorm(n); if (k && !idx.has(k)) { idx.set(k, people.length); people.push(String(n).trim()); } }
  const cells = people.map(() => Array.from({ length: days + 1 }, () => ({ recs: [], msgs: [] })));
  for (const r of recs) {
    if (!r.day.startsWith(ym + "-")) continue;
    if (r.act !== "入場" && r.act !== "離場") continue;
    if (res !== "全部" && r.res !== res) continue;
    const pi = idx.get(r.key); if (pi === undefined) continue;
    cells[pi][+r.day.slice(8, 10)].recs.push(r);
  }
  for (const m of msgs) {
    if (!String(m.report_date).startsWith(ym + "-")) continue;
    const pi = idx.get(lkNorm(m.name)); if (pi === undefined) continue;
    cells[pi][+String(m.report_date).slice(8, 10)].msgs.push(m);
  }
  const stat = people.map(() => ({ ins: 0, outs: 0, total: 0, swipeDays: 0, msgOnlyDays: 0, presentDays: 0 }));
  people.forEach((p, pi) => {
    const st = stat[pi];
    for (let d = 1; d <= days; d++) {
      const c = cells[pi][d], rs = c.recs.sort((a, b) => a.sec - b.sec);
      const ins = rs.filter(r => r.act === "入場"), outs = rs.filter(r => r.act === "離場");
      c.first = ins.length ? ins[0].sec : null; c.last = outs.length ? outs[outs.length - 1].sec : null; c.count = rs.length;
      const uniq = (a) => [...new Set(a.filter(Boolean))];
      const where = uniq(c.msgs.map(m => [m.location, m.trade].filter(Boolean).join(" ")));
      c.loc = uniq(c.msgs.map(m => m.location)).join("；"); c.trade = uniq(c.msgs.map(m => m.trade)).join("；");
      c.src = c.count && c.msgs.length ? "刷卡+訊息" : c.count ? "僅刷卡" : c.msgs.length ? "僅訊息" : "無";
      c.note = c.count ? `群組: ${rs[0].grp} | ` + rs.map(r => `${r.act} ${lkHms(r.sec)}`).join(" → ") + (c.msgs.length ? ` | 訊息：${where.join("；")}` : "")
        : c.msgs.length ? `人工點名 | 訊息登記：${where.join("；")}` : "人工點名 | 查無刷卡紀錄";
      st.ins += ins.length; st.outs += outs.length; st.total += rs.length;
      if (c.count) st.swipeDays++; else if (c.msgs.length) st.msgOnlyDays++;
      if (c.count || c.msgs.length) st.presentDays++;
    }
  });
  return { ym, days, people, cells, stat };
}
const lkVisible = (md, hide) => md.people.map((_, i) => i).filter(i => !hide || md.stat[i].presentDays > 0);
const lkMark = (c) => c.src === "無" ? "" : c.src === "僅訊息" ? "訊" : "✓";
// 乾淨版：版面與「出入統計模板_姓名版」一致（人員清單／自家人員資料／每日統計／月統計／1日～N日），全部是純值、沒有公式
function lkSheets(md, hide, names, ownRows, res) {
  const [Y, M] = md.ym.split("-").map(Number), vis = lkVisible(md, hide), out = [];
  const D31 = Array.from({ length: 31 }, (_, i) => i + 1), WK = "日一二三四五六";
  out.push(["人員清單", [["姓名", "ID（選填）", "備註"], ...names.map(n => [n, "", ""])], { cols: [16, 16, 24] }]);
  out.push(["自家人員資料", [["自家人員出入紀錄（只列「人員清單」內的人員）"],
    [`共 ${ownRows.length} 筆`],
    ["編號", "時間", "人員", "群組", "地點", "設備", "動作", "結果", "溫度"],
    ...ownRows.map((r, i) => [i + 1, `${r.day} ${lkHms(r.sec)}`, r.name, r.grp || "", r.place || "", r.device || "", r.act, r.res, r.temp || ""])],
    { cols: [8, 20, 12, 8, 14, 14, 8, 12, 8] }]);
  const mark = (pi, d) => d <= md.days ? lkMark(md.cells[pi][d]) : "";
  out.push(["每日統計", [["每日出勤統計（有出入紀錄打勾）"],
    ["年", Y, "月", M, "", "顯示", hide ? "隱藏無出入者" : "全部人員", "", "結果", res, "", "✓＝有刷卡　訊＝只在群組訊息裡（沒刷卡）"],
    ["星期", "", ...D31.map(d => d <= md.days ? WK[new Date(Y, M - 1, d).getDay()] : "")],
    ["序", "姓名", ...D31.map(d => d <= md.days ? d : ""), "出勤天數"],
    ...vis.map((pi, k) => [k + 1, md.people[pi], ...D31.map(d => mark(pi, d)), md.stat[pi].presentDays]),
    ["", "當日出勤人數", ...D31.map(d => d <= md.days ? vis.filter(pi => md.cells[pi][d].src !== "無").length : ""), vis.reduce((a, pi) => a + md.stat[pi].presentDays, 0)]],
    { cols: [5, 14, ...D31.map(() => 4.5), 10] }]);
  const sum = (f) => vis.reduce((a, pi) => a + f(md.stat[pi]), 0);
  out.push(["月統計", [["月統計"], [`統計月份：${Y} 年 ${M} 月　結果：${res}`],
    ["※ 入場／離場次數只計刷卡紀錄；出勤天數＝有刷卡或在群組訊息登記的天數"],
    ["序", "姓名", "入場次數", "離場次數", "總筆數", "出勤天數"],
    ["", "公司合計", sum(s => s.ins), sum(s => s.outs), sum(s => s.total), sum(s => s.presentDays)],
    ...vis.map((pi, k) => { const s = md.stat[pi]; return [k + 1, md.people[pi], s.ins, s.outs, s.total, s.presentDays]; })],
    { cols: [5, 14, 11, 11, 11, 11] }]);
  for (let d = 1; d <= md.days; d++) {
    const dd = lkPad(d);
    out.push([`${d}日`, [[`${M}月${dd}日人員進出場紀錄`], [""], ["日期", "人員", "ID", "進場時間", "出場時間", "刷卡次數", "備註"],
      ...md.people.map((p, pi) => { const c = md.cells[pi][d];
        return [`${md.ym}-${dd}`, p, "-", c.first == null ? "-" : lkHms(c.first), c.last == null ? "-" : lkHms(c.last), c.count, c.note]; })],
      { cols: [13, 14, 14, 12, 12, 10, 100], merge: "A1:G1" }]);
  }
  return out;
}

// ================= 網頁部分 =================
let lkSwipe = null, lkFileRoster = [], lkModel = null;

function lkNames() { return roster.length ? roster : lkFileRoster; }
async function lkFetchMsgs(ym) {
  if (!CONFIG_OK) return { rows: [], note: "（尚未設定資料庫，無法對照訊息）" };
  const [Y, M] = ym.split("-").map(Number), last = `${ym}-${lkPad(new Date(Y, M, 0).getDate())}`;
  const { data, error } = await sb.from("daily_entries").select("report_date,trade,location,name").gte("report_date", `${ym}-01`).lte("report_date", last).limit(20000);
  if (error) return { rows: [], note: "（讀取訊息記錄失敗：" + errText(error) + "）" };
  return { rows: data, note: "" };
}
let lkRecs = [], lkMsgs = [];
async function lkLoadDb(ym) {
  const [Y, M] = ym.split("-").map(Number), last = `${ym}-${lkPad(new Date(Y, M, 0).getDate())}`, all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("swipe_records").select("day,sec,name,grp,place,device,act,res,temp").gte("day", `${ym}-01`).lte("day", last).order("id").range(from, from + 999);
    if (error) return { rows: all, err: "（讀取資料庫刷卡資料失敗：" + errText(error) + "）" };
    all.push(...data.map(r => ({ ...r, key: lkNorm(r.name) })));
    if (data.length < 1000) break;
  }
  return { rows: all, err: "" };
}
async function lkRun() {
  const ym = $("lkMonth").value; if (!ym) return;
  const names = lkNames(), box = $("lkSummary");
  if (!names.length) { msg(box, "還沒有人員清單：請先在上面新增人員，或匯入含「人員清單」工作表的姓名版。", "warn"); $("lkDayBox").replaceChildren(); $("lkGrid").replaceChildren(); return; }
  const mm = await lkFetchMsgs(ym); lkMsgs = mm.rows;
  let recs = [], srcNote = "";
  if (lkSwipe && lkSwipe.recs.some(r => r.day.startsWith(ym + "-"))) { recs = lkSwipe.recs; srcNote = "刷卡資料：剛匯入的檔案。"; }
  else if (CONFIG_OK) {
    const db = await lkLoadDb(ym); recs = db.rows;
    srcNote = db.err || (db.rows.length ? `刷卡資料：資料庫備份（${db.rows.length} 筆）。` : "這個月資料庫裡還沒有刷卡資料，請匯入檔案。");
  }
  lkRecs = recs;
  lkModel = lkCompute({ recs, names, msgs: mm.rows, ym, res: $("lkRes").value });
  lkFillDays(); lkRender(mm.note + " " + srcNote);
}
// 把「自家人員」的刷卡紀錄存進資料庫（以月份為單位，同月重存會覆蓋）
async function lkSaveDb() {
  const box = $("lkSaveMsg");
  if (!CONFIG_OK) { msg(box, "尚未設定資料庫，無法備份到雲端。可用下方「下載備份」存成檔案。", "warn"); return; }
  const keys = new Set(lkNames().map(lkNorm)), own = lkSwipe.recs.filter(r => keys.has(r.key));
  if (!own.length) { msg(box, "檔案中找不到人員清單內的人，沒有存入資料庫。", "warn"); return; }
  const byMonth = {}; own.forEach(r => (byMonth[r.day.slice(0, 7)] ||= []).push(r));
  let saved = 0;
  for (const [ym, rows] of Object.entries(byMonth)) {
    const [Y, M] = ym.split("-").map(Number), first = `${ym}-01`, last = `${ym}-${lkPad(new Date(Y, M, 0).getDate())}`;
    const { count, error: ce } = await sb.from("swipe_records").select("id", { count: "exact", head: true }).gte("day", first).lte("day", last);
    if (ce) { msg(box, "備份失敗：" + errText(ce) + "（請確認已執行 備份表.sql）", "err"); return; }
    if (count > 0 && !confirm(`資料庫裡 ${ym} 已有 ${count} 筆刷卡資料，要用這個檔案的 ${rows.length} 筆覆蓋嗎？`)) { msg(box, `已取消：${ym} 維持原本資料庫內容。`, "warn"); continue; }
    msg(box, `備份 ${ym} 中…`, "warn");
    const del = await sb.from("swipe_records").delete().gte("day", first).lte("day", last);
    if (del.error) { msg(box, "備份失敗：" + errText(del.error), "err"); return; }
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000).map(r => ({ day: r.day, sec: r.sec, name: r.name, grp: r.grp, place: r.place, device: r.device, act: r.act, res: r.res, temp: r.temp }));
      const { error } = await sb.from("swipe_records").insert(chunk);
      if (error) { msg(box, `備份 ${ym} 中斷（已存 ${i} 筆）：` + errText(error) + "。請重新選一次檔案再存。", "err"); return; }
    }
    saved += rows.length;
  }
  if (saved) msg(box, `已備份到資料庫：${saved} 筆（只存人員清單內的人；其他公司人員不存）。之後不用再匯入，選月份就能看。`, "ok");
}
// 下載備份：格式與原始匯出檔一致（匯入資料＋人員清單），之後可直接再匯入
$("lkBackupBtn").onclick = () => {
  if (!lkModel) { alert("請先匯入檔案或選月份"); return; }
  const ym = lkModel.ym, keys = new Set(lkNames().map(lkNorm));
  const own = lkRecs.filter(r => r.day.startsWith(ym + "-") && keys.has(r.key)).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.sec - b.sec);
  const wb = XLSX.utils.book_new(), add = (n, a) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), n);
  add("匯入資料", [["時間", "人員", "群組", "地點", "設備", "動作", "結果", "溫度"], ...own.map(r => [`${r.day} ${lkHms(r.sec)}`, r.name, r.grp || "", r.place || "", r.device || "", r.act, r.res, r.temp || ""])]);
  add("人員清單", [["姓名", "ID（選填）", "備註"], ...lkNames().map(n => [n, "", ""])]);
  add("訊息記錄", [["日期", "位置", "工種", "姓名"], ...lkMsgs.map(r => [r.report_date, r.location || "", r.trade, r.name])]);
  XLSX.writeFile(wb, `備份_${ym}.xlsx`);
};
function lkFillDays() {
  const sel = $("lkDay"), keep = sel.value; sel.replaceChildren();
  for (let d = 1; d <= lkModel.days; d++) { const o = el("option", d + " 日"); o.value = d; sel.append(o); }
  sel.value = keep && +keep <= lkModel.days ? keep : "1";
}
function lkRender(note) {
  const md = lkModel, hide = $("lkHide").value === "hide", vis = lkVisible(md, hide), d = +$("lkDay").value || 1;
  const cnt = (s) => vis.filter(pi => md.cells[pi][d].src === s).length;
  const present = vis.filter(pi => md.cells[pi][d].src !== "無").length;
  const sb_ = el("div", `${md.ym}-${lkPad(d)}：名單 ${vis.length} 人，有來 ${present} 人（刷卡+訊息 ${cnt("刷卡+訊息")}、僅刷卡 ${cnt("僅刷卡")}、僅訊息 ${cnt("僅訊息")}），沒記錄 ${cnt("無")} 人。${note || ""}`, "ok");
  $("lkSummary").replaceChildren(sb_);
  const tbl = (head, rows, leftCols) => { const t = document.createElement("table"), tr = document.createElement("tr");
    head.forEach(h => tr.append(el("th", h))); t.append(tr);
    rows.forEach(r => { const row = document.createElement("tr"); r.forEach((c, i) => { const td = el("td", c); if (leftCols && leftCols.includes(i)) td.style.textAlign = "left"; row.append(td); }); t.append(row); });
    return t; };
  const rows = vis.map((pi, k) => { const c = md.cells[pi][d];
    return [k + 1, md.people[pi], c.src, c.first == null ? "-" : lkHms(c.first), c.last == null ? "-" : lkHms(c.last), c.count, c.loc, c.trade, c.note]; });
  $("lkDayBox").replaceChildren(tbl(["序", "人員", "來源", "進場", "出場", "刷卡次數", "位置", "工種", "備註"], rows, [6, 7, 8]));
  const dh = Array.from({ length: md.days }, (_, i) => i + 1);
  const g = vis.map((pi, k) => [k + 1, md.people[pi], ...dh.map(x => lkMark(md.cells[pi][x])), md.stat[pi].presentDays]);
  g.push(["", "當日出勤人數", ...dh.map(x => vis.filter(pi => md.cells[pi][x].src !== "無").length), ""]);
  const legend = el("div", "✓ = 有刷卡　訊 = 只在群組訊息裡（沒刷卡）　空白 = 沒記錄", "warn");
  $("lkGrid").replaceChildren(legend, tbl(["序", "姓名", ...dh, "出勤天數"], g));
}

$("swipeFile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return; const box = $("swipeMsg");
  msg(box, "讀取中…（6 萬筆的檔案約需十幾秒，請稍候）", "warn");
  await new Promise(r => setTimeout(r, 50));
  try {
    const buf = await f.arrayBuffer();
    const sheetNames = XLSX.read(buf, { type: "array", bookSheets: true }).SheetNames;
    const want = [sheetNames.includes("匯入資料") ? "匯入資料" : sheetNames[0]];
    if (sheetNames.includes("人員清單")) want.push("人員清單");
    const wb = XLSX.read(buf, { type: "array", sheets: want });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[want[0]], { header: 1, raw: true, defval: "" });
    if (!rows.length) throw new Error("檔案是空的");
    const head = rows[0].map(x => String(x).trim()), ix = (k, d) => head.indexOf(k) >= 0 ? head.indexOf(k) : d;
    const cT = ix("時間", 0), cN = ix("人員", 1), cG = ix("群組", 2), cP = ix("地點", 3), cV = ix("設備", 4), cA = ix("動作", 5), cR = ix("結果", 6), cH = ix("溫度", 7);
    const recs = []; let total = 0, bad = 0; const months = {};
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i], key = lkNorm(r[cN]); if (!key) continue; total++;
      const t = lkParseTime(r[cT], XLSX.SSF); if (!t) { bad++; continue; }
      recs.push({ day: t.day, sec: t.sec, key, name: String(r[cN]).trim(), act: String(r[cA]).trim(), res: String(r[cR]).trim(), grp: String(r[cG]).trim(), place: String(r[cP] ?? "").trim(), device: String(r[cV] ?? "").trim(), temp: String(r[cH] ?? "").trim() });
      const ym = t.day.slice(0, 7); months[ym] = (months[ym] || 0) + 1;
    }
    lkFileRoster = want[1] ? XLSX.utils.sheet_to_json(wb.Sheets["人員清單"], { header: 1, raw: true, defval: "" }).slice(1).map(r => String(r[0]).trim()).filter(Boolean) : [];
    lkSwipe = { recs };
    const best = Object.keys(months).sort((a, b) => months[b] - months[a])[0];
    if (best) $("lkMonth").value = best;
    const kids = [el("div", `已讀取「${f.name}」：${total} 筆${bad ? `（${bad} 筆時間無法辨識，已略過）` : ""}，資料月份 ${best || "?"}。資料只在你的瀏覽器處理，不會上傳。`, "ok")];
    if (lkFileRoster.length) {
      const b = el("button", `把檔案裡的人員清單（${lkFileRoster.length} 人）加入網站名單`, "sec sm");
      b.onclick = async () => {
        if (!CONFIG_OK) { alert("尚未設定資料庫"); return; }
        const have = new Set(roster.map(lkNorm)), add = lkFileRoster.filter(n => !have.has(lkNorm(n)));
        if (!add.length) { alert("名單都已經在網站裡了"); return; }
        const { error } = await sb.from("roster").upsert(add.map(name => ({ name })));
        if (error) { alert("加入失敗：" + errText(error)); return; }
        await loadRoster(); await lkRun(); alert(`已加入 ${add.length} 人`);
      };
      kids.push(b);
    }
    box.replaceChildren(...kids);
    if (CONFIG_OK && !roster.length && lkFileRoster.length) {
      const { error } = await sb.from("roster").upsert(lkFileRoster.map(name => ({ name })));
      if (!error) { await loadRoster(); kids.push(el("div", `網站人員清單原本是空的，已自動加入檔案裡的 ${lkFileRoster.length} 人。`, "ok")); box.replaceChildren(...kids); }
    }
    await lkRun();
    await lkSaveDb();
  } catch (err) { msg(box, "讀取失敗：" + errText(err), "err"); }
};
["lkRes", "lkMonth"].forEach(id => $(id).onchange = lkRun);
["lkHide", "lkDay"].forEach(id => $(id).onchange = () => lkModel && lkRender(""));
$("lkExport").onclick = () => {
  if (!lkModel) { alert("請先匯入檔案或選月份"); return; }
  const ym = lkModel.ym, names = lkNames(), keys = new Set(names.map(lkNorm));
  const own = lkRecs.filter(r => r.day.startsWith(ym + "-") && keys.has(r.key)).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.sec - b.sec);
  const wb = XLSX.utils.book_new();
  for (const [name, aoa, o] of lkSheets(lkModel, $("lkHide").value === "hide", names, own, $("lkRes").value)) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (o.cols) ws["!cols"] = o.cols.map(w => ({ wch: w }));
    if (o.merge) ws["!merges"] = [XLSX.utils.decode_range(o.merge)];
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  XLSX.writeFile(wb, `出入統計_${ym}_姓名版格式_無公式.xlsx`);
};
// ===== 人員清單：批次輸入（「名字 名字 名字」或一行一個）＋草稿暫存 =====
const RK = "rosterDraft.v1";
function rsParse(text) {
  const parts = /[\n\r]/.test(text) ? text.split(/[\n\r,，、;；\t]+/) : text.split(/[\s,，、;；]+/);
  const seen = new Set(), out = [];
  for (const p of parts) { const n = p.trim(), k = lkNorm(n); if (n && !seen.has(k)) { seen.add(k); out.push(n); } }
  return out;
}
function rsDiff() {
  const want = rsParse($("rosterText").value), have = new Set(roster.map(lkNorm)), wk = new Set(want.map(lkNorm));
  return { add: want.filter(n => !have.has(lkNorm(n))), del: roster.filter(n => !wk.has(lkNorm(n))) };
}
function rsHint() {
  const d = rsDiff(), box = $("rosterHint");
  if (!d.add.length && !d.del.length) { localStorage.removeItem(RK); box.replaceChildren(el("div", `名單已是最新（資料庫 ${roster.length} 人）`, "ok")); }
  else box.replaceChildren(el("div", `⚠ 這份名單尚未更新到資料庫：將新增 ${d.add.length} 人、移除 ${d.del.length} 人。按「更新名單」才會生效（草稿已暫存，關掉網頁也不會不見）。`, "warn"));
}
function rsSync() { const saved = localStorage.getItem(RK); $("rosterText").value = saved ?? roster.join("\n"); rsHint(); }
$("rosterText").oninput = () => { localStorage.setItem(RK, $("rosterText").value); rsHint(); };
$("rosterApply").onclick = async () => {
  if (!CONFIG_OK) { alert("尚未設定資料庫"); return; }
  const d = rsDiff(); if (!d.add.length && !d.del.length) { alert("沒有變更"); return; }
  if (d.del.length && !confirm(`將新增 ${d.add.length} 人、移除 ${d.del.length} 人（${d.del.slice(0, 5).join("、")}${d.del.length > 5 ? "…" : ""}）。已存的歷史記錄不受影響。確定要更新？`)) return;
  if (d.add.length) { const { error } = await sb.from("roster").upsert(d.add.map(name => ({ name }))); if (error) { alert("更新失敗：" + errText(error)); return; } }
  for (let i = 0; i < d.del.length; i += 100) { const { error } = await sb.from("roster").delete().in("name", d.del.slice(i, i + 100)); if (error) { alert("移除失敗：" + errText(error)); return; } }
  localStorage.removeItem(RK); await loadRoster(); await lkRun();
};
const _loadRoster = loadRoster;
loadRoster = async function () { await _loadRoster(); rsSync(); };
rsSync();
$("lkMonth").value = today().slice(0, 7);
if (CONFIG_OK) loadRoster().then(lkRun);
