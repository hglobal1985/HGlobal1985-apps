/**
 * 後台「NAS 影片庫」：放微信影片的 NAS 現在好不好、斷過幾次，和它的提醒。
 * 杜杜龍 2027-01-02：停電、斷網時前台不可以出現任何錯誤、自動跳過；後台發站內訊息和 Email 給超級管理員。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { notified } from "../../kernel/notify.ts";
import { holders } from "../../kernel/org.ts";
import type { Watch } from "../../kernel/sources.ts";
import { agoText, daysAgo, freeOf, lastedMin, type Light, minutesText, type NasPage, type Outage, sizeText, whenText } from "../../shared.ts";
import { goneNow, nasLive } from "../depot/nas-gone.ts";
import { askNas, nasHome, wakeNas } from "../media/nas.ts";
import { runWatches } from "../notices/owner.ts";
import { appRows, checkApps, outagesOf } from "./apps.ts";
import { pulseNow } from "./nas-pulse.ts";

const LINK = "/admin/nas";
const DOWN = "nas-down";

/** 每 5 分鐘：問一輪每一款 App；NAS 斷了、好了馬上講，不等一小時一次的檢查。 */
export async function appsRound(b: Base): Promise<{ note: string }> {
  const { note, down, back } = await checkApps(b);
  const ok = back.find((x) => x.app === "nas");
  if (ok || down.includes("nas")) await runWatches(b, { only: [DOWN] });
  if (ok) await tellBack(b, ok);
  return { note };
}
/** 說過斷了的那一次，好了才說「恢復了」。 */
async function tellBack(b: Base, x: Outage): Promise<void> {
  if (!(await b.settings("nas")).backTell) return;
  const said = await row(b.db, "SELECT 1 FROM owner_alerts WHERE kind = ? AND k = ?", DOWN, x.since);
  if (!said || (await row(b.db, "SELECT 1 FROM owner_watch WHERE kind = ? AND off = 1", DOWN))) return;
  const n = notified(b, { type: "nas_back", to: await holders(b, ["super_admin"]), title: "NAS 恢復了，微信影片已經放回來", body: `從 ${whenText(x.since)} 開始，斷了大約 ${minutesText(lastedMin(x, Date.now()))}。`, link: LINK });
  await write(b.db, n.list);
  await n.wake();
}

/** NAS 現在連不到（從什麼時候開始、連續幾次）；連得到是 null。 */
async function away(b: Base): Promise<{ since: string; bad: number } | null> {
  const r = nasHome(b.env) ? (await appRows(b)).get("nas") : undefined;
  return r && !r.ok ? r : null;
}
export const nasWatches: Watch[] = [
  {
    kind: DOWN, type: "nas_down", group: "error", label: "連不到放影片的 NAS", desc: "家裡的 NAS 停電、斷網或關機；連續幾次沒有回應才講，可以在「NAS 影片庫」改", link: LINK, gapH: 1, title: () => "連不到 NAS，微信影片先自動跳過",
    run: async (b) => {
      const [r, { downTimes }] = await Promise.all([away(b), b.settings("nas")]);
      return r && r.bad >= downTimes ? [{ k: r.since, label: `從 ${whenText(r.since)} 開始沒有回應，請看看是不是停電、斷網，或 NAS 關機了。短影音會自動跳過微信影片，會員不會看到錯誤；NAS 恢復以後會自己放回來` }] : [];
    },
  },
  {
    // 連不到的時候一定也沒有同步：那是同一件事，只講上面那一種。
    kind: "nas-sync", group: "error", label: "NAS 很久沒有同步", desc: "NAS 連得到，但是很久沒有送新影片過來；幾小時才講，可以在「NAS 影片庫」改", link: LINK, title: () => "NAS 很久沒有同步影片",
    run: async (b) => {
      const [p, r, { syncHours }] = await Promise.all([pulseNow(b), away(b), b.settings("nas")]);
      return nasHome(b.env) && syncHours && p && !r && b.ms - Date.parse(p.at) > syncHours * 3_600_000 ? [{ k: p.at, label: `上次同步是${agoText(p.at, b.ms)}，新增、改過的影片還沒有過來` }] : [];
    },
  },
  {
    kind: "nas-space", group: "quota", label: "NAS 的空間快滿了", desc: "硬碟剩不到幾成才講，可以在「NAS 影片庫」改", link: LINK, title: () => "NAS 的空間快滿了",
    run: async (b) => {
      const [p, { freePct }] = await Promise.all([pulseNow(b), b.settings("nas")]);
      const pct = freeOf(p);
      return p && pct !== null && pct < freePct ? [{ k: "space", label: `只剩 ${sizeText(p.free)}（${pct}%）。「垃圾桶」資料夾裡有 ${p.bin} 支，確定不要的可以刪掉` }] : [];
    },
  },
  {
    kind: "nas-gone", group: "error", label: "NAS 一次少了很多影片", desc: "多半是 NAS 或同步出問題，先沒有下架，等你看過", link: LINK, title: () => "NAS 一次少了很多影片，先沒有下架",
    run: async (b) => {
      const { ask } = await goneNow(b);
      return ask ? [{ k: "gone", label: `少了 ${ask.n} 支（原本 ${ask.total} 支）。是你刪的，到「NAS 影片庫」按確定` }] : [];
    },
  },
];

/** GET /admin/nas：現在就問一次，看到的一定是這一刻的。 */
export async function nasPage(c: Ctx): Promise<NasPage> {
  const on = !!nasHome(c.env);
  const [ok, r, pulse, live, outages, edits, gone] = await Promise.all([on && askNas(c.env, 4000), away(c), pulseNow(c), nasLive(c), outagesOf(c, "nas", daysAgo(30)), row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM nas_edits"), goneNow(c)]);
  const [state, text]: [Light, string] = !on ? ["unknown", "網站還沒有接上 NAS"] : ok ? ["ok", "連得到"] : ["bad", r ? `從 ${whenText(r.since)} 開始連不到` : "剛剛連不到"];
  return { on, state, text, pulse, live, outages, edits: edits?.n ?? 0, gone };
}
/** POST /admin/nas/sync：叫它現在就同步一輪。 */
export async function syncNow(c: Ctx): Promise<{ ok: true }> {
  const got = nasHome(c.env) ? await wakeNas(c.env, c.ms) : "away";
  if (got === "old") return fail(409, "nas_old", "NAS 上的小程式是舊版，要重新安裝一次才能用這個按鈕");
  return got === "ok" ? { ok: true } : fail(409, "nas_away", "現在連不到 NAS，它恢復以後會自己同步");
}
