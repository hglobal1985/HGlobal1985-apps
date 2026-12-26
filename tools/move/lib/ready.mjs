/**
 * 停機以前先試過「正式站第一次才會跑到」的幾件事。演練用的是另一套名字，這些演練都沒有碰到：
 *   ① 從這台機器打得開正式網站（上線的自動檢查要一直打它）
 *   ② 兩支新程式真的傳得上去：接的資料庫、佇列、寄信、別的小程式有一樣不對，傳的時候就會被退回來；舊網站的機密和變數有沒有全部跟過來
 *   ③ 最前面那一層接得到網域：用一個舊網站沒在用的網址（/_hg/…）真的拿一個檔案看看
 * 全部不影響舊網站：傳上去的那一版沒有人用得到，而且是「停機」的樣子，萬一被誤開也只會顯示升級中。
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { HERE, wrangler } from "../../../apps/learn/scripts/cloud.mjs";
import { running, upload, valuesOf } from "../../../apps/learn/scripts/release.mjs";
import { tryFiles } from "../../../apps/learn/scripts/target.mjs";
import { ROOT } from "./dbs.mjs";

const NOTE = "上線前先試傳，沒有給任何人用";
/** 和上線後的自動檢查（smoke.mjs）用同一個名字去打：這個名字會不會被網域的防護擋下來，停機以前就要知道。 */
const get = (url) => fetch(url, { headers: { "user-agent": "hg-deploy-check" }, signal: AbortSignal.timeout(20_000), redirect: "manual" }).catch(() => null);
export const answer = async (url) => (await get(url))?.status ?? 0;
/** 繳作業、點餐：上線的最後一步也會看它們打不打得開。 */
export const OTHERS = ["https://homework.hglobal1985.com/", "https://join.hglobal1985.com/"];
/** 這樣的回答＝打不開。404 不算：點餐沒有活動的時候，首頁平常就是 404。 */
export const dead = (s) => !s || s === 403 || s === 429 || s >= 500;

/**
 * 舊網站的部署指令要先停用：新舊網站在 Cloudflare 上是同一個名字，上線以後只要有人照舊的說明書部署一次，
 * 舊網站就會蓋回新網站上，而且它的安全檢查擋不住（線上那一版在 main 裡）。舊程式收起來以後就沒有這件事。
 */
export function oldDeployOff() {
  const file = join(ROOT, "apps/launch/package.json");
  const { deploy = "", preview = "" } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).scripts : {};
  if (/(?:safe|preview)-deploy/.test(`${deploy} ${preview}`)) throw new Error("舊網站的部署指令還能用，上線以後有人照舊的說明書部署一次，舊網站就會蓋回來。先把 apps/launch/package.json 的 deploy、preview 停用、合併進 main，再跑這個指令（怎麼改寫在 docs/new/上線當天.md）");
}

/** 傳一版沒有人用的，再和現在在跑的那一版比：機密、後台設定的變數，一個都不能少。 */
async function tryUpload(t, file, vars, say) {
  const now = (await running(t))[0]?.version_id;
  const id = upload({ ...t, file }, { ...vars, CLOSED: "1" }, NOTE, "try");
  const [had, has] = await Promise.all([now ? valuesOf(t, now) : null, valuesOf(t, id)]);
  if (!had || !has) return say(`${t.name}：新版傳得上去；讀不到它接了哪些設定，這一項沒有比到`);
  const lost = [...had].filter((x) => !has.has(x));
  if (lost.length) throw new Error(`${t.name} 的新版少了 ${lost.length} 個舊網站在用的設定：${lost.join("、")}`);
  say(`${t.name}：新版傳得上去，舊網站的 ${had.size} 個機密和變數都跟過來了`);
}
export async function tryFirst({ learn, id, say, pause = 3000 }) {
  for (const url of [`${learn.url}/`, `${id.url}/login`, ...(learn.rehearsal ? [] : OTHERS)]) {
    const s = await answer(url);
    // 演練那一套剛建好是停機的（回 503），有回答就好
    if (learn.rehearsal ? !s : dead(s)) throw new Error(`從這台機器打不開 ${url}（${s ? `回 ${s}` : "沒有回答"}），上線時的自動檢查一定過不了，先弄清楚再停機`);
  }
  const file = learn.rehearsal ? { learn: learn.file } : tryFiles(id.name);
  await tryUpload(id, id.file, { SHA: "try" }, say);
  await tryUpload(learn, file.learn, { GIT_SHA: "try", PREVIEW: "0" }, say);
  if (learn.rehearsal) return;
  wrangler(["deploy", "-c", file.edge]);
  const dir = join(HERE, "dist/_hg");
  const js = existsSync(dir) && readdirSync(dir).find((f) => f.endsWith(".js"));
  if (!js) throw new Error("沒有打包好的檔案可以試（dist/_hg）");
  for (let i = 0; ; i++) {
    const r = await get(`${learn.url}/_hg/${js}?try=${Date.now()}`);
    if (r?.status === 200 && /javascript/.test(r.headers.get("content-type") ?? "")) break;
    if (i >= 20) throw new Error(`最前面那一層接不到網域：/_hg/${js} 回 ${r?.status ?? "（沒有回答）"} ${r?.headers.get("content-type") ?? ""}`);
    await new Promise((ok) => setTimeout(ok, pause));
  }
  say("最前面那一層接得到網域");
}
