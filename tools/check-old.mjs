/**
 * 舊功能逐頁核對：舊網站的每一個後台頁、每一個前台網址，在新網站有沒有地方去、那一頁做好了沒。
 *   node --no-warnings tools/check-old.mjs          只列缺的
 *   node --no-warnings tools/check-old.mjs --all    全部列出來（做成表格）
 *   node --no-warnings tools/check-old.mjs --done   有缺就算沒過（上線前一定要過）
 * 舊網址打到新網站會先照 routes.ts 的 OLD_PATHS、各後台頁登記的 old 換成新網址；要查資料才知道去哪裡的（課程、系列、儲存櫃…）由 GET /at 回答，這裡標「查資料」。
 */
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { matcher } from "../apps/app/src/shell/match.ts";
import { PAGES, movedAdmin } from "../packages/shared/src/pages/index.ts";
import { asksAt, movedPath } from "../packages/shared/src/routes.ts";
import { GONE, OLD_ADMIN, OLD_FRONT, OWN } from "./old-pages.mjs";

const dir = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const files = (p) => (existsSync(dir(p)) ? readdirSync(dir(p), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx$/.test(f)).map((f) => `./${f}`) : []);
const front = matcher(files("apps/app/app"));
const admin = matcher(files("apps/app/pages/admin"));
const MISSING = { list: "選單有登記，畫面還沒做", none: "沒有地方去" };
/** 新網址 → 這一頁做好了沒（空白＝好了）。own＝不可以掉進 [編號] 那一頁。 */
function lack(path, own) {
  const [bare] = path.split("?");
  if (/^\/admin(\/|$)/.test(bare)) {
    const file = admin(bare.replace(/^\/admin/, "") || "/");
    if (file && !/\[(room|\.\.\.)/.test(file)) return "";
    return PAGES.some((p) => p.path === bare) ? MISSING.list : MISSING.none;
  }
  const file = front(bare) ?? "";
  return !file || file === "./[...path].tsx" || (own && file.includes("[")) ? "這一頁還沒做" : "";
}
/** 和伺服器一樣的順序：先看 OLD_PATHS，再看後台頁登記的 old，最後才查資料。 */
function check([old, title, say = ""]) {
  const [path, search = ""] = old.split("?");
  if (/小程式/.test(say)) return { old, title, to: old, ok: true, say };
  const to = movedPath(path, search) ?? movedAdmin(path, search) ?? old;
  if (to === old && asksAt(path, search)) return { old, title, to: "查資料", ok: true, say };
  const bad = lack(to, say === OWN && to === old);
  const name = PAGES.find((p) => p.path === to.split("?")[0])?.title ?? "";
  return { old, title, to, ok: !bad, say: bad ? (say === GONE ? `${GONE}，要有地方轉過去` : bad) : name };
}
const args = process.argv.slice(2);
let bad = 0;
for (const [name, list] of [["後台", OLD_ADMIN], ["前台", OLD_FRONT]]) {
  const got = list.map(check);
  const miss = got.filter((x) => !x.ok);
  bad += miss.length;
  console.log(`${name}：舊的 ${got.length} 頁，新網站有的 ${got.length - miss.length}、還缺 ${miss.length}`);
  for (const x of args.includes("--all") ? got : miss) console.log(`${x.ok ? "  ✓" : "  ✗"} ${x.old} ${x.title} → ${x.to} ${x.say}`);
}
if (args.includes("--done") && bad) process.exitCode = 1;
