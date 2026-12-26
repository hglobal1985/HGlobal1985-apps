/** 把「沒有搬過去的資料」寫進新的資料庫：上線後杜杜龍在後台「搬家以後」一筆一筆看、處理好就打勾。 */
const NO = new Set(["不用", "不用處理", ""]);

const OPENERS = {
  what: "開場短影音",
  name: "每張大卡放幾支 50 秒的短片",
  why: "新功能，還沒有放影片。沒放的時候，打開短影音的第一支是 YouTube：畫面馬上有，但要多等幾秒才會動；放了以後一秒多就開始播",
  redo: "後台「開場短影音」選影片放上去",
};

/** 報告 → moved_left 的列（id 照順序）。titleOf＝課程、教材的編號換成名字（沒有就 null）。 */
export function leftRows(r, titleOf = () => null) {
  const rows = [{ kind: "at", name: r.at }];
  for (const s of r.skipped) rows.push({ kind: "row", what: s.what, name: titleOf(s.name) ?? (s.name || titleOf(s.id) || s.id), why: s.why, redo: NO.has(String(s.redo ?? "").trim()) ? "" : s.redo });
  // 整份不搬的：同一個原因只寫一次；空的表沒有人會想知道。
  const why = new Map();
  for (const t of r.old) if (t.skip && t.rows) why.set(t.skip, [...(why.get(t.skip) ?? []), t.name.split(".")[1]]);
  for (const [text, names] of why) rows.push({ kind: "table", name: names.join("、"), why: text });
  for (const n of r.notes) rows.push({ kind: "note", why: n.text });
  return rows.map((x, i) => ({ id: i + 1, what: "", name: "", why: "", redo: "", ...x }));
}
export function saveLeft(db, report) {
  const names = new Map(db.prepare("SELECT id, title FROM lessons UNION ALL SELECT id, title FROM courses").all().map((x) => [x.id, x.title]));
  const rows = leftRows(report, (id) => names.get(id) || null);
  // 舊網站沒有這個功能，所以不是「沒搬到」，但沒放的話打開短影音會比較慢，要讓杜杜龍看得到。
  if (!db.prepare("SELECT 1 FROM clips LIMIT 1").get()) rows.push({ id: rows.length + 1, kind: "row", ...OPENERS });
  const put = db.prepare("INSERT INTO moved_left (id, kind, what, name, why, redo) VALUES (?, ?, ?, ?, ?, ?)");
  db.exec("BEGIN");
  for (const r of rows) put.run(r.id, r.kind, r.what, String(r.name).slice(0, 200), String(r.why).slice(0, 1000), r.redo);
  db.exec("COMMIT");
  return rows.length;
}
