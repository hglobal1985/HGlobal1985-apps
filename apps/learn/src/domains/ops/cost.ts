/**
 * 雲端花費（後台「雲端花費」）。用量、價目、暫停都由「用量保全」（hglobal-guard）負責，這裡每小時把累計記下來，才畫得出每天花多少。
 * 信箱、帳號名稱只給這一頁看，不存進資料庫。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { audit } from "../../kernel/audit.ts";
import { many, row, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import type { TodoSource, Watch } from "../../kernel/sources.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { type Check, CLAUDE_FREE_USD, cloudDay, type CostItem, type CostPage, costDays, costSort, DB_MAX_GB, type DbSize, fileMonthUsd, guessUsd, isSuper, iso, twd, twdText } from "../../shared.ts";
import { muxApi, muxReady } from "../media/mux.ts";

const LINK = "/admin/cost";
const DAY = 86_400_000;
/** 用量保全回的東西（只寫這裡用到的）。時間是毫秒。 */
type Overview = {
  ready: boolean; problem: "" | "key" | "blind"; ok_at: number; cycle_day: number; cycle_start: number; cycle_end: number; account_name: string; notify_email: string; plan_usd: number; extra_usd: number;
  items: { id: string; name: string; share: number; extra_usd: number; used: number; included: number; unit: string; period: string; now: number | null; unknown: boolean }[];
  apps: { id: string; name: string; paused: { at: number; reason: string } | null }[];
};
const KEPT = "ops.cost";
/** null＝沒有接上用量保全（本機）；連不到會丟錯誤。一分鐘內重複問用同一份。 */
export async function askGuard(b: Base): Promise<Overview | null> {
  const had = b.mem.note<Overview>(KEPT);
  if (had) return had;
  if (!b.env.GUARD_ADMIN) return null;
  const o = (await Promise.race([b.env.GUARD_ADMIN.overview(), new Promise((_, no) => setTimeout(() => no(new Error("用量保全太久沒有回答")), 6000))])) as Overview;
  b.mem.keep(KEPT, o, 60_000);
  return o;
}
const forget = (b: Base): void => b.mem.keep(KEPT, undefined, 0);

/** 每小時：把這一期的累計記在「最近一次查到」的那一天。 */
export async function noteCost(j: Job): Promise<{ note: string }> {
  const o = await askGuard(j);
  if (!o) return { note: "沒有接上用量保全" };
  if (!o.ready || !o.ok_at) return { note: "用量保全還沒有查到用量" };
  const day = cloudDay(o.ok_at);
  const list = o.items.filter((i) => !i.unknown && (i.used > 0 || i.extra_usd > 0 || i.now));
  await write(j.db, list.map((i) => put(j, day, i.id, i.used, i.extra_usd, i.now)));
  return { note: o.problem ? "現在查不到用量" : `這一期多花 ${twdText(o.extra_usd)}` };
}
const put = (b: Base, day: string, item: string, used: number, usd: number, now: number | null) =>
  st(b.db, "INSERT INTO cloud_days (day, item, used, usd, now) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(day, item) DO UPDATE SET used = ?3, usd = ?4, now = ?5", day, item, used, usd, now);

/** Mux 每個月免費的播放分鐘；它要晚半天才算得出來。 */
const MUX_FREE = 100_000;
/** 每天一次：這個月影片一共播了幾分鐘。 */
export async function noteMux(j: Job): Promise<{ note: string }> {
  if (!muxReady(j.env)) return { note: "沒有設定 Mux 的權杖" };
  const hour = (ms: number) => Math.floor(ms / 3_600_000) * 3600;
  const now = new Date(j.ms);
  const from = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const to = j.ms - 13 * 3_600_000;
  if (to - from < 2 * 3_600_000) return { note: "月初還沒有資料" };
  let sec = 0;
  for (let page = 1; page <= 10; page++) {
    const r = await muxApi(j.env, "GET", `/video/v1/delivery-usage?limit=100&page=${page}&timeframe[]=${hour(from)}&timeframe[]=${hour(to)}`);
    if (r.status !== 200) throw new Error(`Mux 沒有回答（${r.status}）`);
    const list = (r.json as { data?: { delivered_seconds?: number }[] }).data ?? [];
    sec += list.reduce((a, x) => a + (x.delivered_seconds ?? 0), 0);
    if (list.length < 100) break;
  }
  await write(j.db, [put(j, cloudDay(j.ms), "mux", sec / 60, 0, null)]);
  return { note: `這個月播了 ${Math.round(sec / 60).toLocaleString("en-US")} 分鐘` };
}

/** 每個資料庫現在多大：查一下，回答裡就附著大小。 */
async function dbSizes(b: Base): Promise<DbSize[]> {
  const all: [string, string, Base["db"]][] = [["hg-learn", "行動大學主資料", b.env.DB], ["hg-learn-watch", "觀看紀錄", b.env.WATCH], ["hg-learn-events", "點閱和速度的次數", b.env.EVENTS], ["hg-chat", "聊天", b.env.CHAT]];
  return Promise.all(
    all.map(async ([name, label, db]) => {
      const r = await db.prepare("SELECT 1").all().catch(() => null);
      const n = r?.meta.size_after;
      return { name, label, gb: n === undefined ? null : n / 1e9 };
    }),
  );
}
const cycleOf = (o: Overview | null, now: number): CostPage["cycle"] => {
  // 連不到用量保全：先照每月 12 日起算。
  const d = new Date(now);
  const at = (m: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 12);
  const from = o?.cycle_start ?? (at(0) <= now ? at(0) : at(-1));
  const end = o?.cycle_end ?? (at(0) <= now ? at(1) : at(0));
  return { from: cloudDay(from), to: cloudDay(end - 1), nth: Math.floor((now - from) / DAY) + 1, total: Math.round((end - from) / DAY), day: o?.cycle_day ?? 12 };
};
const item = (id: string, name: string, used: number, included: number, unit: string, period: string, note: string, link?: string): CostItem => ({ id, name, used, included, unit, share: included ? used / included : 0, usd: 0, now: null, period, unknown: false, note, link });

/** GET /admin/cost */
export async function costPage(c: Ctx): Promise<CostPage> {
  const [o, dbs] = await Promise.all([askGuard(c).catch(() => "off" as const), dbSizes(c)]);
  const g = o === "off" ? null : o;
  const cycle = cycleOf(g, c.ms);
  const month = cloudDay(c.ms).slice(0, 7);
  const [days, claude, thumbs, mux] = await many<[{ day: string; item: string; usd: number }, { total: number; month: number }, { n: number }, { used: number }]>(
    c.db,
    st(c.db, "SELECT day, item, usd FROM cloud_days WHERE day >= ? AND item != 'mux'", cycle.from),
    st(c.db, "SELECT COALESCE(SUM(micro_usd), 0) AS total, COALESCE(SUM(CASE WHEN month = ? THEN micro_usd END), 0) AS month FROM ai_spend", month),
    st(c.db, "SELECT COALESCE(SUM(n), 0) AS n FROM thumb_use WHERE month = ?", month),
    st(c.db, "SELECT used FROM cloud_days WHERE day >= ? AND item = 'mux' ORDER BY day DESC LIMIT 1", `${month}-01`),
  );
  const items = (g?.items ?? []).map((i): CostItem => ({
    id: i.id, name: i.name, used: i.used, included: i.included, unit: i.unit, share: i.share, usd: i.extra_usd, now: i.now, period: i.period, unknown: i.unknown,
    ...(i.id === "r2Size" && i.now ? { note: `現在一共 ${i.now.toFixed(1)} GB，一直放著一個月約 ${twdText(fileMonthUsd(i.now, c.ms))}`, link: "/admin/storage" } : {}),
    ...(i.id === "d1Size" && i.now ? { note: `現在一共 ${i.now.toFixed(2)} GB` } : {}),
    ...(i.id === "ai" ? { note: "每天早上八點重新算", link: "/admin/ai" } : {}),
  }));
  const list = costDays(days, cycle.from, cloudDay(c.ms), Object.fromEntries(items.map((i) => [i.id, i.name])));
  const paid = claude[0] ?? { total: 0, month: 0 };
  return {
    problem: o === "off" ? "off" : !g || !g.ready ? "none" : g.problem, at: g?.ok_at ? iso(g.ok_at) : null, cycle,
    planUsd: g?.plan_usd ?? 5, usd: g?.extra_usd ?? 0, guess: g ? guessUsd(g.extra_usd, list, cycle.total - cycle.nth) : null,
    items: costSort(items),
    others: [
      item("claude", "Claude 額度", paid.total / 1e6, CLAUDE_FREE_USD, "美元", "一共", `這個月用了 ${(paid.month / 1e6).toFixed(2)} 美元；用完會自動改用 Cloudflare 的免費額度`, "/admin/ai"),
      ...(muxReady(c.env) ? [item("mux", "影片播放（Mux）", mux[0]?.used ?? 0, MUX_FREE, "分鐘", "這個月", "算到半天前；YouTube、乾淨世界的影片不算")] : []),
      item("thumbs", "新做的縮圖", thumbs[0]?.n ?? 0, 5000, "張", "這個月", "用完就先顯示原圖，不會收錢"),
    ],
    days: list, dbs, mail: g?.notify_email ?? "", account: g?.account_name ?? "",
    paused: (g?.apps ?? []).flatMap((a) => (a.paused ? [{ app: a.id, name: a.name, at: iso(a.paused.at), reason: a.paused.reason }] : [])),
  };
}

const guardOf = (c: Ctx) => c.env.GUARD_ADMIN ?? fail(409, "no_guard", "這裡沒有接上用量保全");
/** POST /admin/cost/resume：恢復背景工作＝同意繼續花；之後的用量從現在重新算。 */
export async function resumeApp(c: Ctx): Promise<{ ok: true }> {
  const { app = "" } = await c.body<{ app?: string }>();
  if (!(await guardOf(c).resume(String(app)))) return fail(400, "bad_input", "沒有這個可以恢復的 App");
  forget(c);
  await write(c.db, [audit(c, "cost.resume", "app", String(app), "恢復背景工作")]);
  return { ok: true };
}
/** PUT /admin/cost/day：帳單從每月幾號開始。 */
export async function setBillDay(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { day } = await c.body<{ day?: number }>();
  if (!Number.isInteger(day) || day! < 1 || day! > 31) return fail(400, "bad_input", "請選 1 到 31 日");
  const was = (await askGuard(c))?.cycle_day ?? 12;
  await guardOf(c).setCycleDay(day!);
  forget(c);
  const { stmt, undo } = undoable(c, "ops.billday", "帳單日改好了", { day: was });
  await write(c.db, [stmt, audit(c, "cost.day", "guard", "", `帳單從每月 ${was} 日改成 ${day} 日開始`)]);
  return { undo };
}
export async function undoBillDay(c: Ctx, d: { day: number }): Promise<void> {
  await guardOf(c).setCycleDay(d.day);
  forget(c);
}
/** PUT /admin/cost/key：換一把用量金鑰（只能讀用量的）。保全會先試查一次，能用才加密存起來；這裡不留。 */
export async function setKey(c: Ctx): Promise<{ ok: true }> {
  const b = await c.body<{ key?: string; mail?: string }>();
  const mail = (await askGuard(c))?.notify_email || String(b.mail ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return fail(400, "bad_mail", "請填用量異常時要寄信到哪個信箱");
  const why = await guardOf(c).saveKey({ key: String(b.key ?? ""), email: mail });
  if (why) return fail(400, "bad_key", why);
  forget(c);
  await write(c.db, [audit(c, "cost.key", "guard", "", "換了一把用量金鑰")]);
  return { ok: true };
}

/** 今天多花多少台幣（「今天」的小卡）；還沒記到＝null。 */
export async function costToday(b: Base): Promise<number | null> {
  const day = cloudDay(b.ms);
  const [list] = await many<[{ day: string; item: string; usd: number }]>(b.db, st(b.db, "SELECT day, item, usd FROM cloud_days WHERE day >= ? AND item != 'mux'", cloudDay(b.ms - 3 * DAY)));
  if (!list.some((x) => x.day === day)) return null;
  const from = list.reduce((a, x) => (x.day < a ? x.day : a), day);
  // 剛換一期時累計會歸零，相減是負的，costDays 會當成 0。
  return twd(costDays(list, from, day, {}).at(-1)?.usd ?? 0);
}
/** 健康看板的燈。 */
export async function costCheck(b: Base): Promise<Check> {
  const base = { key: "cost", label: "雲端花費", link: LINK };
  const o = await askGuard(b);
  if (!o?.ready) return { ...base, state: "unknown", text: "還沒有給用量金鑰，看不到花多少" };
  const stop = o.apps.filter((a) => a.paused);
  if (stop.length) return { ...base, state: "bad", text: `已經自動暫停${stop.map((a) => a.name).join("、")}的背景工作` };
  if (o.problem) return { ...base, state: "warn", text: o.problem === "key" ? "用量金鑰不能用了，要換一把" : "暫時查不到用量" };
  return { ...base, state: o.extra_usd >= 10 ? "warn" : "ok", text: o.extra_usd >= 0.03 ? `這一期多花約 ${twdText(o.extra_usd)}` : "都在免費額度裡" };
}
/** 自動暫停了：要不要恢復由杜杜龍決定（保全已經寄過信，早上不再提醒一次）。 */
export const pausedTodo: TodoSource = {
  kind: "cost.paused", label: "背景工作自動暫停了", unit: "件", icon: "ph-coins-fill", tint: "red",
  mine: async (c) => {
    const items = isSuper(c.me)
      ? ((await askGuard(c))?.apps ?? []).flatMap((a) =>
          a.paused
            ? [{ id: `cost.paused:${a.id}`, kind: "cost.paused", title: `「${a.name}」的背景工作自動暫停了`, at: iso(a.paused.at), link: LINK, lines: [`原因：${a.paused.reason}`, "會員登入、看課、報名都不受影響"], buttons: [{ label: "恢復", path: "/admin/cost/resume", body: { app: a.id }, tone: "main" as const }] }]
            : [],
        )
      : [];
    return { n: items.length, items };
  },
  waiting: async () => [],
};
export const costWatches: Watch[] = [
  {
    kind: "mux-80", group: "quota", label: "影片播放快到免費量", desc: "Mux 的影片這個月播到 8 萬分鐘（每月免費 10 萬分鐘）時講一次；只通知，不會擋會員看影片", link: LINK, everyH: 12, title: () => "Mux 影片播放快到這個月的免費量",
    run: async (b) => {
      const month = cloudDay(b.ms).slice(0, 7);
      const r = await row<{ used: number }>(b.db, "SELECT used FROM cloud_days WHERE day >= ? AND item = 'mux' ORDER BY day DESC LIMIT 1", `${month}-01`);
      return r && r.used >= MUX_FREE * 0.8 ? [{ k: month, label: `這個月播了 ${Math.round(r.used).toLocaleString("en-US")} 分鐘，免費 ${MUX_FREE.toLocaleString("en-US")} 分鐘` }] : [];
    },
  },
  {
    kind: "files-1tb", group: "quota", label: "檔案用到 1 TB", desc: "全站的檔案一共用到 1 TB（一直放著每月約 590 元）時講一次，只通知、不擋", link: LINK, everyH: 12, title: () => "全站檔案用到 1 TB 了",
    run: async (b) => {
      const r = await row<{ now: number }>(b.db, "SELECT now FROM cloud_days WHERE day >= ? AND item = 'r2Size' ORDER BY day DESC LIMIT 1", cloudDay(b.ms - 3 * DAY));
      return r && r.now >= 1000 ? [{ k: "1tb", label: `現在 ${Math.round(r.now).toLocaleString("en-US")} GB，一個月約 ${twdText(fileMonthUsd(r.now, b.ms))}` }] : [];
    },
  },
  {
    kind: "db-full", group: "quota", label: "資料庫快滿了", desc: `一個資料庫最大 ${DB_MAX_GB} GB，用到八成時講一次，好先把舊紀錄搬走`, link: LINK, everyH: 12, title: () => "有資料庫快滿了",
    run: async (b) => (await dbSizes(b)).filter((d) => (d.gb ?? 0) >= DB_MAX_GB * 0.8).map((d) => ({ k: d.name, label: `${d.label} ${d.gb!.toFixed(1)} GB` })),
  },
  {
    kind: "thumbs", group: "quota", label: "這個月的縮圖快用完", desc: "新做的縮圖用到九成時講一次；用完先顯示原圖（比較慢），不會收錢，下個月自動恢復", link: "/admin/pictures", title: () => "這個月的縮圖快用完了",
    run: async (b) => {
      const month = b.now.slice(0, 7);
      const [r, t] = await Promise.all([row<{ n: number }>(b.db, "SELECT COALESCE(SUM(n), 0) AS n FROM thumb_use WHERE month = ?", month), b.settings("thumbs")]);
      return r && r.n >= t.monthly * 0.9 ? [{ k: month, label: `做了 ${r.n.toLocaleString("en-US")} 張，一個月最多 ${t.monthly.toLocaleString("en-US")} 張` }] : [];
    },
  },
];
