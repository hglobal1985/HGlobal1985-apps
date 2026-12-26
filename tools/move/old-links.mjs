/**
 * 舊網址全部打得開：把舊資料庫裡分享過的、存在通知裡的每一種網址列出來，一個一個拿去開新網站，看是不是打開同一門課、同一個人、同一個檔案。
 *   node --no-warnings tools/move/old-links.mjs <舊資料夾> <新資料夾> [--show] [--only 課程]
 * 用搬好的資料開一個只在本機的網站（用超級管理員的身分看，才不會把「沒有權限」當成打不開）。
 */
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { startSite } from "../speed/cloud.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n) && !!args.splice(args.indexOf(n), 1);
const opt = (n) => (args.includes(n) ? args.splice(args.indexOf(n), 2)[1] : null);
const show = flag("--show");
const only = opt("--only");
const port = Number(opt("--port") ?? 8826);
const [from, to] = args;
if (!from || !to) throw new Error("用法：old-links.mjs <舊資料夾> <新資料夾>");
const old = new DatabaseSync(join(from, "old-learn.sqlite"), { readOnly: true });
const oldId = new DatabaseSync(join(from, "old-id.sqlite"), { readOnly: true });
const fresh = new DatabaseSync(join(to, "hg-learn.sqlite"), { readOnly: true });
const all = (db, sql, ...v) => db.prepare(sql).all(...v);

/** [哪一種, 網址, 應該是什麼 { kind, id }]；沒寫 id 的只看打不打得開。 */
const list = [];
const add = (what, path, want = null) => (!only || what.includes(only)) && list.push({ what, path, want });
const enc = (s) => encodeURIComponent(s);

const links = all(old, "SELECT slug, kind, value FROM short_links");
const older = all(old, "SELECT slug, kind, value FROM short_link_aliases");
const slugOf = (kind, value) => links.find((x) => x.kind === kind && x.value === value)?.slug;
const slugsOf = (kind, value) => [...links, ...older].filter((x) => x.kind === kind && x.value === value).map((x) => x.slug);
// 名字其實是中心的系列（/us → 美國洛杉磯中心）：後來改成中心，網址帶到那個中心
const centers = new Set([...links, ...older].filter((x) => x.kind === "center").map((x) => x.value));
const kindOf = (x) => (centers.has(x.value) ? "center" : x.kind);
for (const x of [...links, ...older]) add(x.kind === "center" ? "中心短網址" : "系列短網址", `/${x.slug}`, { kind: kindOf(x) });
for (const { value } of links.filter((x) => x.kind === "center")) add("中心舊網址", `/courses?center=${enc(value)}`, { kind: "center" }), add("中心舊網址", `/center/${enc(value)}`, { kind: "center" });
for (const x of links.filter((x) => x.kind === "series")) add("系列舊網址", `/series/${enc(x.value)}`, { kind: kindOf(x) });

/** 課程：中心／總部的網址、系列的網址、改名前的別名、流水號、最早的編號。 */
const has = new Set(all(fresh, "SELECT id FROM courses").map((x) => x.id));
const courses = all(old, "SELECT id, title, series, url_name, mat_url, host_center_key AS host, course_no AS no FROM courses");
for (const c of courses) if (!has.has(c.id)) console.log(`（沒有搬過去的課程：${c.title}）`);
courses.splice(0, courses.length, ...courses.filter((c) => has.has(c.id)));
const main = new Map();
for (const c of courses) {
  const want = { kind: "course", id: c.id };
  add("課程編號", `/course/${c.id}`, want);
  if (c.no) add("課程流水號", `/course/${c.no}`, want);
  const scope = c.host ? slugOf("center", c.host) : "hq";
  if (c.url_name && scope) add("課程網址", `/${scope}/${c.url_name}`, want), main.set(c.id, `/${scope}/${c.url_name}`);
  const ser = slugOf("series", c.series);
  if (c.mat_url && ser) add("課程網址", `/${ser}/${c.mat_url}`, want), main.has(c.id) || main.set(c.id, `/${ser}/${c.mat_url}`);
}
const live = new Set(courses.map((c) => c.id));
for (const a of all(old, "SELECT scope, url_name AS name, course_id AS id FROM course_url_aliases")) if (live.has(a.id)) for (const s of a.scope ? slugsOf("center", a.scope) : ["hq"]) add("課程別名", `/${s}/${a.name}`, { kind: "course", id: a.id });
for (const a of all(old, "SELECT series, name, course_id AS id FROM material_url_aliases")) if (live.has(a.id)) for (const s of slugsOf("series", a.series)) add("課程別名", `/${s}/${a.name}`, { kind: "course", id: a.id });

/** 教材：分享編號（?3、/3、短影音那一支）、最早的 /learn/課程/教材。 */
const lessons = all(old, "SELECT n.course_id AS was, l.course_id AS course, n.lesson_id AS lesson, n.no FROM lesson_share_nos n JOIN lessons l ON l.id = n.lesson_id").filter((x) => live.has(x.was) && live.has(x.course));
for (const x of lessons) {
  // 同一筆教材可以出現在好幾張清單裡，也可能後來搬到別門課：打開分享時的那一張，或是它現在在的那一門，都算對
  const at = main.get(x.was) ?? `/course/${x.was}`;
  add("教材編號", `${at}?${x.no}`, { kind: "course", id: x.course, or: x.was });
  add("教材編號", `${at}/${x.no}`, { kind: "course", id: x.course, or: x.was });
  add("短影音", `/reel${at}/${x.no}`, { kind: "reel", id: x.lesson });
  add("最早的教材網址", `/learn/${x.was}/${x.lesson}`, { kind: "course", id: x.course, or: x.was });
}
for (const x of all(old, "SELECT code, lesson_id AS lesson FROM reel_codes")) add("短影音代碼", `/reel/${x.code}`, { kind: "reel", id: x.lesson });

/** 人物、會員編號、我的最愛、食譜、雲端檔案、檔案標籤。 */
/** 人物代碼：內容裡已經沒有這個名字的（舊網站也找不到這一位），不算。 */
const loose = (s) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const said = new Set(all(old, "SELECT sharer, extra_sharers FROM lessons").flatMap((r) => `${r.sharer ?? ""}、${r.extra_sharers ?? ""}`.split(/[、,，;；|\n/／&＆+＋"[\]{}:]+/).map(loose)));
const quiet = [];
for (const x of all(old, "SELECT code, name_key AS k FROM sharer_codes")) (said.has(loose(x.k)) ? add("人物網址", `/${x.code}`, { kind: "person" }) : quiet.push(x.code));
if (quiet.length) console.log(`（內容裡已經沒有的人物代碼：${quiet.length} 個，不算）`);
/** 會員編號＝國碼＋編號（系統配的編號自己就有國碼）；夫妻共用同一個編號的，照會員固定的先後加 -1、-2（舊網站的規則）。 */
const numbers = all(oldId, "SELECT UPPER(CASE WHEN substr(number, 1, 2) = country THEN number ELSE country || number END) AS code, member_id AS id FROM member_numbers WHERE position = 0 ORDER BY member_id");
const same = Map.groupBy(numbers, (x) => x.code);
const mine = new Map(numbers.map((x) => [x.id, same.get(x.code).length > 1 ? `${x.code}-${same.get(x.code).indexOf(x) + 1}` : x.code]));
for (const [id, code] of mine) if (!/^[A-Z]{2}\d{3,20}(-\d)?$/.test(code)) mine.delete(id); // 打錯的編號（不到三個數字），舊網站也打不開
for (const [id, code] of mine) add("會員編號", `/${code}`, { kind: "person", member: id });
for (const [code, who] of same) if (who.length > 1) add("夫妻共用的編號", `/${code}`);
for (const x of all(oldId, "SELECT code FROM public_code_history")) if (/^[A-Z]{2}\d{3,20}$/i.test(x.code)) add("換過的會員編號", `/${x.code}`);
for (const x of all(old, "SELECT id, owner_sub AS owner, number, slug FROM my_lists")) {
  add("我的最愛", `/my-list/${x.id}`);
  if (mine.has(x.owner)) add("我的最愛", `/${mine.get(x.owner)}/${enc(x.slug || x.number)}`, { kind: "list", id: x.id });
}
for (const x of all(old, "SELECT id FROM recipes WHERE status = 'published'")) add("食譜", `/recipe/${x.id}`);
/** 檔案的分享網址＝/會員編號/2026-k7m（現在的、改過的、最早的流水號）；別人的私密檔案連超級管理員也打不開，那才是對的。 */
const cloud = all(old, "SELECT id, owner_sub AS owner, share_code AS code, share_no AS no, level = 'private' AS shut FROM locker_items WHERE owner_sub <> 'fm-library'");
const shut = new Set(cloud.filter((x) => x.shut).map((x) => x.id));
for (const x of cloud) {
  add("雲端檔案", `/f/${x.id}`, { kind: "file", id: x.id });
  if (mine.has(x.owner)) for (const code of [x.code, x.no].filter(Boolean)) add("雲端檔案編號", `/${mine.get(x.owner)}/${code}`, { kind: "file", id: x.id });
}
for (const x of all(old, "SELECT owner_sub AS owner, code, item_id AS id FROM locker_share_alias")) if (mine.has(x.owner)) add("雲端檔案編號", `/${mine.get(x.owner)}/${x.code}`, { kind: "file", id: x.id });
for (const x of all(old, "SELECT DISTINCT owner_sub AS owner FROM lockers")) if (mine.has(x.owner)) add("個人雲端", `/${mine.get(x.owner)}/LINE`);
/** 課程檔案下載：以前每個檔案都有自己的一頁，現在打開用到它的那一堂課；標籤的編號、短網址、最早的 /files?brand=。 */
const used = Map.groupBy(all(old, "SELECT item_id AS id, course_id AS course FROM file_uses"), (x) => x.id);
for (const [id, uses] of used) add("檔案庫的檔案", `/f/${id}`, { kind: "moved", of: uses.map((x) => x.course) });
for (const x of all(old, "SELECT l.id, l.no, l.slug, COALESCE(b.name, c.name) AS name FROM file_tag_links l LEFT JOIN brand_logos b ON b.id = l.id LEFT JOIN file_cats c ON c.id = l.id WHERE COALESCE(b.name, c.name) IS NOT NULL")) {
  const want = { kind: "tag", name: x.name };
  for (const path of [`/tag/${x.no}`, `/files?brand=${x.id}`, ...(x.slug ? [`/tag/${x.slug}`, `/tag/${x.slug}/${x.no}`] : [])]) add("檔案的標籤", path, want);
}
for (const x of all(old, "SELECT DISTINCT link FROM notifications WHERE link LIKE '/%'")) add("通知裡的連結", x.link);

const s = await startSite({ port, data: to, lag: null });
const login = await s.login("super");
const cookie = login.cookies.map((c) => c.split(";")[0]).join("; ");
const base = `http://localhost:${port}`;
const later = [];
const exec = { waitUntil: (p) => void later.push(Promise.resolve(p).catch(() => 0)), passThroughOnException() {} };
const ask = (path, accept) => s.app.fetch(new Request(base + path, { redirect: "manual", headers: { cookie, accept, "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36" } }), s.env, exec);
const bad = [];
const sum = new Map();
/** 雲端檔案：/f/編號 直接問那個檔案；會員編號/LINE/編號 先問這個網址是什麼。回真的打開的是哪一個。 */
async function fileAt(u) {
  let id = /^\/f\/([\w-]+)$/.exec(u.pathname)?.[1];
  if (!id) id = /^f\/([\w-]+)$/.exec((await (await ask(`/api/v3/at?path=${enc(decodeURIComponent(u.pathname))}`, "application/json")).json()).rest ?? "")?.[1];
  const res = id ? await ask(`/api/v3/locker/files/${id}`, "application/json") : null;
  if (res?.status === 200) return { id: (await res.json()).file.id };
  return res?.status === 403 && shut.has(id) ? { id } : { why: id ? `檔案打不開（${res.status}）` : "沒有打開檔案" };
}
/** 檔案庫的舊編號：伺服器會說「搬到哪一堂課」，畫面就直接打開那一堂。 */
async function movedAt(u) {
  const res = await ask(`/api/v3/locker/files/${u.pathname.split("/").at(-1)}`, "application/json");
  const to = (await res.json()).error?.to;
  if (!to) return `檔案打不開（${res.status}）`;
  const [path, search] = to.split("?");
  return (await (await ask(`/api/v3/at?path=${enc(decodeURIComponent(path))}&search=${enc(search ? `?${search}` : "")}`, "application/json")).json()).id;
}
/** 標籤頁：網址上寫的編號、短網址，打開的是不是同一個標籤。 */
async function tagAt(u) {
  const key = /^\/tag\/(.+)$/.exec(u.pathname)?.[1] ?? u.searchParams.get("brand") ?? "";
  const res = await ask(`/api/v3/depot/files?tag=${enc(decodeURIComponent(key))}`, "application/json");
  return res.status === 200 ? (await res.json()).tag?.name : `打不開（${res.status}）`;
}
async function check(x) {
  let path = x.path;
  let res;
  for (let i = 0; i < 4; i++) {
    res = await ask(path, "text/html");
    if (res.status < 300 || res.status >= 400) break;
    path = res.headers.get("location").replace(base, "");
  }
  await res.body?.cancel();
  let why = res.status === 200 ? "" : `打不開（${res.status}）${path === x.path ? "" : ` → ${path}`}`;
  if (!why && x.want?.kind === "file") {
    const got = await fileAt(new URL(path, base));
    why = got.why ?? (got.id === x.want.id ? "" : `應該打開 ${x.want.id}，打開的是 ${got.id}`);
  } else if (!why && x.want?.kind === "moved") {
    const id = await movedAt(new URL(path, base));
    why = x.want.of.includes(id) ? "" : `應該打開 ${x.want.of}，打開的是 ${id}`;
  } else if (!why && x.want?.kind === "tag") {
    const name = await tagAt(new URL(path, base));
    why = name === x.want.name ? "" : `應該打開「${x.want.name}」，打開的是「${name}」`;
  } else if (!why && x.want) {
    const u = new URL(path, base);
    const at = await (await ask(`/api/v3/at?path=${enc(decodeURIComponent(u.pathname))}&search=${enc(u.search)}`, "application/json")).json();
    if (x.want.kind === "reel") {
      if (!/^\/(reel\/|$)/.test(u.pathname)) why = `沒有停在短影音：${path}`;
    } else if (at.kind !== x.want.kind) why = `應該是 ${x.want.kind}，變成 ${at.kind} ${path}`;
    else if (x.want.id && at.id !== x.want.id && at.id !== x.want.or) why = `應該打開 ${x.want.id}，打開的是 ${at.id}`;
  }
  const n = sum.get(x.what) ?? { all: 0, bad: 0 };
  sum.set(x.what, { all: n.all + 1, bad: n.bad + (why ? 1 : 0) });
  if (why) bad.push(`${x.what}　${decodeURI(x.path)}　${why}`);
  else if (show) console.log(`✓ ${x.what}　${decodeURI(x.path)} → ${decodeURI(path)}`);
}
const begin = Date.now();
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let i = next++; i < list.length; i = next++) await check(list[i]).catch((e) => bad.push(`${list[i].what}　${list[i].path}　檢查時出錯：${e.message}`));
}));
await Promise.all(later);
for (const [what, n] of sum) console.log(`${n.bad ? "✗" : "✓"} ${what}：${n.all} 個${n.bad ? `，${n.bad} 個不對` : ""}`);
const most = new Map();
for (const b of bad) {
  const k = b.split("　")[0];
  most.set(k, (most.get(k) ?? 0) + 1);
  if (most.get(k) <= 6) console.log(`   ${b}`);
}
console.log(`\n${list.length} 個舊網址，${bad.length ? `${bad.length} 個不對` : "全部打得開"}（${((Date.now() - begin) / 1000).toFixed(1)} 秒）`);
s.close?.();
process.exit(bad.length ? 1 : 0);
