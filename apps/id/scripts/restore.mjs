/**
 * 從備份還原會員中心的資料。後台沒有按鈕，網站也沒有網址可以叫：這一支只是在資料庫排一件工作，
 * 會員中心的排程一分鐘內開始做，做到哪、結果如何都寫在同一列。要有 Cloudflare 帳號權限的人才用得了。
 *
 *   npm run restore -w @hg/id                      有哪幾份備份、最近做過的還原
 *   npm run restore -w @hg/id -- 2026-12-25        把不見的補回來（改過的、後來才有的都不動）
 *     --all            改過的也換回那一天的樣子
 *     --part 哪一部分   people 會員、org 中心與獎銜、settings 後台設定；不寫＝全部
 *     --since 時間      資料已經用別的方法倒回去了，要補回那之後的：倒回到什麼時候（2026-12-25T10:00:00Z）
 *     --ok             真的開始（沒有加就只說會做什麼）
 *     --rehearsal 檔   在演練的那一套做
 *   npm run restore -w @hg/id -- --save            先把現在的樣子存一份（before-…），倒回資料庫以前用
 */
import { randomUUID } from "node:crypto";
import { account, cf } from "../../learn/scripts/cloud.mjs";
import { target } from "./target.mjs";

const args = process.argv.slice(2);
const after = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const values = new Set(["--part", "--since", "--rehearsal"].flatMap((k) => (after(k) ? [after(k)] : [])));
const id = args.find((x) => !x.startsWith("--") && !values.has(x));
const [mode, part, since] = [args.includes("--all") ? "all" : "missing", after("--part") ?? "all", after("--since")];
const PARTS = { all: "全部", people: "會員", org: "中心與獎銜", settings: "後台設定" };
const stop = (why) => (console.error(why), process.exit(1));
if (!PARTS[part]) stop(`--part 只能是 ${Object.keys(PARTS).join("、")}`);
if (since && Number.isNaN(Date.parse(since))) stop("--since 要寫成 2026-12-25T10:00:00Z 這種樣子");

const t = await target(after("--rehearsal"));
const vault = t.dbs.find((d) => d.binding === "VAULT").database_id;
const ask = async (sql, ...params) => (await cf(`/accounts/${account()}/d1/database/${vault}/query`, { method: "POST", body: { sql, params } })).result[0].results;
const when = (at) => (at ? new Date(Date.parse(at) + 8 * 3_600_000).toISOString().slice(0, 16).replace("T", " ") : "還沒做完");

if (args.includes("--save")) {
  const name = `before-${new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16).replace(/[T:]/g, "-")}`;
  await ask("INSERT INTO backups (id, at) VALUES (?, ?)", name, new Date().toISOString());
  for (;;) {
    await new Promise((r) => setTimeout(r, 10_000));
    const [b] = await ask("SELECT done_at, rows, note FROM backups WHERE id = ?", name);
    if (b.done_at) {
      console.log(`存好了：${name}，${b.rows} 筆`);
      process.exit(0);
    }
    if (b.note) stop(`沒有存成：${b.note}`);
  }
}
if (!id) {
  console.log("備份（台灣時間）：");
  for (const b of await ask("SELECT id, done_at, rows, bytes, note FROM backups ORDER BY id DESC LIMIT 40")) console.log(`  ${b.id}  ${when(b.done_at)}  ${b.rows} 筆  ${Math.round(b.bytes / 1024)} KB  ${b.note}`);
  console.log("還原：");
  for (const r of await ask("SELECT id, backup_id, at, done_at, note FROM restores WHERE kind = 'real' ORDER BY at DESC LIMIT 10")) console.log(`  ${when(r.at)} 用 ${r.backup_id} → ${when(r.done_at)}  ${r.note}`);
  process.exit(0);
}
console.log(`用 ${id} 這一份，還原「${PARTS[part]}」：${mode === "all" ? "改過的也換回那一天的樣子" : "只補不見的"}${since ? `；資料已經倒回到 ${since}` : ""}`);
console.log("做以前會先把現在的樣子存一份（before-…）；那之後的合併、刪除、停用、登出都照樣算數。");
if (!args.includes("--ok")) stop("還沒有開始。確定要做，請在後面加 --ok");
const job = randomUUID().slice(0, 8);
await ask("INSERT INTO restores (id, kind, backup_id, at, note, state_json) VALUES (?, 'real', ?, ?, '排隊中', ?)", job, id, new Date().toISOString(), JSON.stringify({ mode, part, ...(since ? { since: new Date(since).toISOString() } : {}) }));
for (let last = ""; ; await new Promise((r) => setTimeout(r, 10_000))) {
  const [r] = await ask("SELECT done_at, note, tries FROM restores WHERE id = ?", job);
  const say = `${r.tries ? `第 ${r.tries} 次沒做成，五分鐘後再試：` : ""}${r.note}`;
  if (say !== last) console.log((last = say));
  if (r.done_at) break;
  if (r.tries >= 6) stop("試了六次都不行，已經停下來了。");
}
