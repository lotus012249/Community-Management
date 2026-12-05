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
// 乾淨版（純值、無公式、無合併儲存格）
function lkSheets(md, hide) {
  const vis = lkVisible(md, hide), out = [];
  const dh = Array.from({ length: md.days }, (_, i) => i + 1);
  out.push(["每日統計", [["序", "姓名", ...dh, "出勤天數"],
    ...vis.map((pi, k) => [k + 1, md.people[pi], ...dh.map(d => lkMark(md.cells[pi][d])), md.stat[pi].presentDays]),
    ["", "當日出勤人數", ...dh.map(d => vis.filter(pi => md.cells[pi][d].src !== "無").length), ""]]]);
  const sum = (f) => vis.reduce((a, pi) => a + f(md.stat[pi]), 0);
  out.push(["月統計", [["序", "姓名", "入場次數", "離場次數", "總筆數", "刷卡天數", "僅訊息天數", "出勤天數"],
    ["", "公司合計", sum(s => s.ins), sum(s => s.outs), sum(s => s.total), sum(s => s.swipeDays), sum(s => s.msgOnlyDays), sum(s => s.presentDays)],
    ...vis.map((pi, k) => { const s = md.stat[pi]; return [k + 1, md.people[pi], s.ins, s.outs, s.total, s.swipeDays, s.msgOnlyDays, s.presentDays]; })]]);
  const dayRow = (d, pi) => { const c = md.cells[pi][d];
    return [`${md.ym}-${lkPad(d)}`, md.people[pi], c.first == null ? "-" : lkHms(c.first), c.last == null ? "-" : lkHms(c.last), c.count, c.loc, c.trade, c.src, c.note]; };
  const H = ["日期", "人員", "進場時間", "出場時間", "刷卡次數", "位置", "工種", "來源", "備註"];
  for (const d of dh) out.push([`${d}日`, [H, ...vis.map(pi => dayRow(d, pi))]]);
  out.push(["總明細", [H, ...dh.flatMap(d => vis.filter(pi => md.cells[pi][d].src !== "無").map(pi => dayRow(d, pi)))]]);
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
async function lkRun() {
  const ym = $("lkMonth").value; if (!ym) return;
  const names = lkNames(), box = $("lkSummary");
  if (!names.length) { msg(box, "還沒有人員清單：請先在上面新增人員，或匯入含「人員清單」工作表的姓名版。", "warn"); $("lkDayBox").replaceChildren(); $("lkGrid").replaceChildren(); return; }
  const mm = await lkFetchMsgs(ym);
  lkModel = lkCompute({ recs: lkSwipe ? lkSwipe.recs : [], names, msgs: mm.rows, ym, res: $("lkRes").value });
  lkFillDays(); lkRender(mm.note);
}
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
    const cT = ix("時間", 0), cN = ix("人員", 1), cG = ix("群組", 2), cA = ix("動作", 5), cR = ix("結果", 6);
    const recs = []; let total = 0, bad = 0; const months = {};
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i], key = lkNorm(r[cN]); if (!key) continue; total++;
      const t = lkParseTime(r[cT], XLSX.SSF); if (!t) { bad++; continue; }
      recs.push({ day: t.day, sec: t.sec, key, name: String(r[cN]).trim(), act: String(r[cA]).trim(), res: String(r[cR]).trim(), grp: String(r[cG]).trim() });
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
    await lkRun();
  } catch (err) { msg(box, "讀取失敗：" + errText(err), "err"); }
};
["lkRes", "lkMonth"].forEach(id => $(id).onchange = lkRun);
["lkHide", "lkDay"].forEach(id => $(id).onchange = () => lkModel && lkRender(""));
$("lkExport").onclick = () => {
  if (!lkModel) { alert("請先匯入檔案或選月份"); return; }
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of lkSheets(lkModel, $("lkHide").value === "hide")) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  XLSX.writeFile(wb, `出入對照_${lkModel.ym}_乾淨版.xlsx`);
};
$("lkMonth").value = today().slice(0, 7);
