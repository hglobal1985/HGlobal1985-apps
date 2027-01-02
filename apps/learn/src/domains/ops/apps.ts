/** 每一款 App 好不好：每 5 分鐘問一次。自己（行動大學）用「沒登入的人打開幾個網址」試，別人問它的版本。 */
import type { Base } from "../../kernel/base.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { net } from "../../kernel/net.ts";
import { askSelf } from "../../kernel/self.ts";
import { askNas, nasHome } from "../media/nas.ts";
import { agoText, type AppState, firstData, iso, type Outage, pageOf, SITES } from "../../shared.ts";

type Said = { ver: string; note?: string };
type Way = { app: string; name: string; /** 沒有設定權杖就看不到的，不列出來。 */ when?: (env: Env) => boolean; /** 有自己一種提醒、自己一頁的（後台頁的代碼）：不算在「有 App 沒有回答」裡。 */ page?: string; ask: (b: Base) => Promise<Said> };
const WAIT = 8000;
async function version(res: Promise<Response>): Promise<Said> {
  const r = await res;
  if (!r.ok) throw new Error(`回了 ${r.status}`);
  const j = (await r.json().catch(() => ({}))) as { sha?: string | null };
  return { ver: (j.sha ?? "").slice(0, 7) };
}
const out = (url: string) => net.fetch(url, { signal: AbortSignal.timeout(WAIT) });
export const APPS: readonly Way[] = [
  {
    app: "learn", name: "行動大學",
    ask: async (b) => {
      const bad = await selfTest(b);
      if (bad.length) throw new Error(`打不開 ${bad.join("、")}`);
      return { ver: (b.env.GIT_SHA ?? "").slice(0, 7) };
    },
  },
  { app: "homework", name: "繳作業", ask: (b) => version(b.env.HOMEWORK ? b.env.HOMEWORK.fetch(`${SITES.homework}/api/version`, { signal: AbortSignal.timeout(WAIT) }) : out(`${SITES.homework}/api/version`)) },
  { app: "join", name: "點餐", ask: () => version(out(`${SITES.join}/api/version`)) },
  { app: "id", name: "會員中心", ask: () => version(out(`${SITES.id}/version`)) },
  { app: "edge", name: "圖片與程式檔", when: (env) => !!env.CF_API_TOKEN && !!env.CF_ACCOUNT_ID, ask: edgeErrors },
  // 名冊是每一頁都要問的：另外量它多快。
  { app: "roster", name: "名冊", ask: (b) => b.roster.events(Number.MAX_SAFE_INTEGER, 1).then(() => ({ ver: "" })) },
  {
    app: "nas", name: "放影片的 NAS", when: (env) => !!nasHome(env), page: "nas",
    ask: async (b) => {
      if (!(await askNas(b.env, WAIT))) throw new Error("家裡的 NAS 沒有回應");
      return { ver: "" };
    },
  },
];

/** 最前面那一層（learn-edge）沒有自己的網址可以問：看 Cloudflare 記的，最近半小時有幾次沒做成。 */
async function edgeErrors(b: Base): Promise<Said> {
  const query = "query($a:String!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){w:workersInvocationsAdaptive(limit:10,filter:{scriptName:\"learn-edge\",datetime_geq:$t}){sum{requests errors}}}}}";
  const res = await net.fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { authorization: `Bearer ${b.env.CF_API_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { a: b.env.CF_ACCOUNT_ID, t: iso(Date.now() - 30 * 60_000) } }), signal: AbortSignal.timeout(WAIT),
  });
  const j = (await res.json().catch(() => null)) as { data?: { viewer?: { accounts?: { w?: { sum?: { requests?: number; errors?: number } }[] }[] } } } | null;
  const list = j?.data?.viewer?.accounts?.[0]?.w;
  if (!list) throw new Error(`查不到有沒有出錯（${res.status}）`);
  const n = list.reduce((a, x) => a + (x.sum?.requests ?? 0), 0);
  const bad = list.reduce((a, x) => a + (x.sum?.errors ?? 0), 0);
  if (bad >= 5 && bad / Math.max(1, n) >= 0.02) throw new Error(`最近半小時 ${n} 次裡有 ${bad} 次沒做成`);
  return { ver: "" };
}
/** 照沒登入的人打開網站的方式試幾個網址；回打不開的（程式出錯、資料庫不通）。 */
export async function selfTest(b: Base): Promise<string[]> {
  const paths = ["/", "/find", ...["/", "/find"].flatMap((p) => firstData(p, "").map((x) => `/api/v3${x}`))];
  const bad: string[] = [];
  for (const p of new Set(paths)) {
    const res = await askSelf(b, p).catch(() => null);
    if (!res || res.status >= 500) bad.push(p);
    await res?.body?.cancel().catch(() => undefined);
  }
  return bad;
}

type Row = { app: string; ok: number; ms: number; ver: string; note: string; bad: number; since: string; at: string };
const here = (b: Base): Way[] => APPS.filter((a) => a.when?.(b.env) ?? true);
/** 連續幾次沒有回答才算斷了；只有一次多半是網路抖一下。 */
const DOWN = 2;
/** 問一輪，記下來。down＝這次沒有回答的；back＝上次沒有、這次又有回答的；斷了一陣子的順便記成一筆紀錄。 */
export async function checkApps(b: Base): Promise<{ note: string; down: string[]; back: (Outage & { app: string })[] }> {
  const was = await appRows(b);
  const got = await Promise.all(
    here(b).map(async (a) => {
      const from = Date.now();
      try {
        const said = await a.ask(b);
        return { app: a.app, name: a.name, ok: 1, ms: Date.now() - from, ver: said.ver, note: "" };
      } catch (e) {
        const why = e instanceof Error ? (e.name === "TimeoutError" ? "等太久沒有回答" : e.message) : String(e);
        return { app: a.app, name: a.name, ok: 0, ms: Date.now() - from, ver: "", note: why.slice(0, 200) };
      }
    }),
  );
  const at = iso();
  const back = got.flatMap((g) => {
    const r = was.get(g.app);
    return g.ok && r && !r.ok ? [{ app: g.app, since: r.since, until: at, bad: r.bad }] : [];
  });
  await write(b.db, [
    ...got.map((g) =>
      st(
        b.db,
        `INSERT INTO app_checks (app, ok, ms, ver, note, bad, since, at) VALUES (?1, ?2, ?3, ?4, ?5, 1 - ?2, ?6, ?6)
         ON CONFLICT(app) DO UPDATE SET ms = excluded.ms, ver = CASE WHEN excluded.ver = '' THEN app_checks.ver ELSE excluded.ver END, note = excluded.note,
           bad = CASE WHEN excluded.ok = 1 THEN 0 ELSE app_checks.bad + 1 END, since = CASE WHEN app_checks.ok = excluded.ok THEN app_checks.since ELSE excluded.at END, ok = excluded.ok, at = excluded.at`,
        g.app, g.ok, g.ms, g.ver, g.note, at,
      ),
    ),
    ...back.filter((x) => x.bad >= DOWN).map((x) => st(b.db, "INSERT OR IGNORE INTO app_outages (app, since, until) VALUES (?, ?, ?)", x.app, x.since, x.until)),
  ]);
  const down = got.filter((g) => !g.ok);
  return { note: down.length ? `沒有回答：${down.map((g) => g.name).join("、")}` : "都正常", down: down.map((g) => g.app), back };
}
/** 一款從 since 以後斷過幾次（新的在前面）；現在還斷著的也算一次。 */
export async function outagesOf(b: Base, app: string, since: string): Promise<Outage[]> {
  const [list, now] = await Promise.all([rows<Outage>(b.db, "SELECT since, until FROM app_outages WHERE app = ? AND since > ? ORDER BY since DESC", app, since), appRows(b)]);
  const r = now.get(app);
  return [...(r && !r.ok && r.bad >= DOWN ? [{ since: r.since, until: "" }] : []), ...list];
}

/** 太久沒問到＝不知道；只有一次沒回答先算黃燈，連續兩次才算壞了。 */
export function appState(a: Pick<Way, "app" | "name" | "page">, r: Row | undefined, now: number): AppState {
  const base = { app: a.app, name: a.name, ver: r?.ver ?? "", ms: r?.ms ?? 0, at: r?.at ?? null, ...(a.page ? { path: pageOf(a.page)?.path } : {}) };
  if (!r || now - Date.parse(r.at) > 20 * 60_000) return { ...base, state: "unknown", text: r ? `${agoText(r.at, now)}以後就沒有問到` : "還沒有問過" };
  if (!r.ok) return { ...base, state: r.bad >= DOWN ? "bad" : "warn", text: r.bad >= DOWN ? `${agoText(r.since, now)}開始沒有回答：${r.note}` : `剛剛沒有回答：${r.note}` };
  return r.ms > 3000 ? { ...base, state: "warn", text: `有回答，但是要等 ${(r.ms / 1000).toFixed(1)} 秒` } : { ...base, state: "ok", text: "正常" };
}
export async function appRows(b: Base): Promise<Map<string, Row>> {
  return new Map((await rows<Row>(b.db, "SELECT app, ok, ms, ver, note, bad, since, at FROM app_checks")).map((r) => [r.app, r]));
}
export async function appStates(b: Base): Promise<AppState[]> {
  const had = await appRows(b);
  return here(b).map((a) => appState(a, had.get(a.app), Date.now()));
}
/** 斷了的（主動提醒用）；有自己一種提醒的不算。 */
export async function appsDown(b: Base): Promise<{ k: string; label: string }[]> {
  const had = await appRows(b);
  return here(b).flatMap((a) => {
    const r = had.get(a.app);
    return !a.page && r && !r.ok && r.bad >= DOWN ? [{ k: `${r.app}:${r.since}`, label: `${a.name}（${r.note}）` }] : [];
  });
}
export async function dbWorks(b: Base): Promise<boolean> {
  try {
    await row(b.db, "SELECT 1");
    return true;
  } catch {
    return false;
  }
}
