/**
 * 幫行動大學看門：每五分鐘打一次它的版本網址，連續三次不通（或還在停機）就寄信給超級管理員一次，恢復了再寄一次。
 * 放在會員中心，是因為行動大學整個停掉時，沒辦法自己通知自己。別的檢查（變慢、背景工作卡住）是行動大學後台「網站健康」在看。
 */
import { SITES } from "../../../../packages/shared/src/sites.ts";
import type { Ctx } from "../env.ts";
import { bind, row, st } from "../lib/db.ts";
import { taiwanTime } from "../lib/when.ts";
import { mailBosses } from "./mail.ts";

const SITE = { name: "寰宇行動大學", url: `${SITES.learn}/api/v2/version` };
/** 連續幾次才算真的不通：一次兩次可能只是網路抖一下。 */
const TIMES = 3;
const WAIT_MS = 10_000;
type Check = { state: "up" | "down"; fails: number; at: string; since: string | null };

/** 看一次：null＝正常，不然就是哪裡不對。 */
async function look(c: Ctx, url: string): Promise<string | null> {
  try {
    const res = await c.fetch(url, { headers: { accept: "application/json", "user-agent": "hglobal-watch/1" }, redirect: "manual", signal: AbortSignal.timeout(WAIT_MS) });
    const v = (await res.json().catch(() => null)) as { sha?: unknown; closed?: unknown } | null;
    if (v?.closed) return "還在停機，整站顯示「網站正在升級中」";
    if (!res.ok) return `網站回 ${res.status}`;
    return v?.sha ? null : "回答看不懂";
  } catch (e) {
    return (e as Error)?.name === "TimeoutError" ? "十秒內沒有回答" : "連不上";
  }
}

/** state 記的是「告訴過大家的狀態」：信寄不出去就先不改，下一次再寄。 */
export async function watchSite(c: Ctx, site = SITE): Promise<{ state: "up" | "down"; fails: number }> {
  const had = await row<Check>(c.vault, "SELECT state, fails, at, since FROM site_checks WHERE url = ?", site.url);
  const wrong = await look(c, site.url);
  const fails = wrong ? (had?.fails ?? 0) + 1 : 0;
  const since = wrong ? (had?.since ?? c.at) : null;
  let state = had?.state ?? "up";
  if (wrong && state === "up" && fails >= TIMES) {
    const sent = await mailBosses(c, `${site.name}打不開`, `${site.name}從 ${taiwanTime(since)} 開始打不開（${wrong}）。\n會員現在可能看不到網站，請找 Claude 處理。恢復以後會再寄一封告訴您。\n這段時間急著停用帳號、強制登出或補救職務，可以用 ${c.issuer}/emergency`);
    if (sent || !c.env.EMAIL) state = "down";
  } else if (!wrong && state === "down") {
    const sent = await mailBosses(c, `${site.name}好了`, `${site.name}已經恢復正常。這次從 ${taiwanTime(had?.since ?? had?.at ?? c.at)} 開始打不開。`);
    if (sent || !c.env.EMAIL) state = "up";
  }
  // 好了但信還沒寄出去：留著開始的時間，下一次寄信時才寫得出來
  const start = !wrong && state === "down" ? (had?.since ?? null) : since;
  const save = st(
    "INSERT INTO site_checks (url, name, state, fails, at, since, note) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (url) DO UPDATE SET name = excluded.name, state = excluded.state, fails = excluded.fails, at = excluded.at, since = excluded.since, note = excluded.note",
    site.url, site.name, state, fails, c.at, start, wrong,
  );
  await bind(c.vault, save).run();
  return { state, fails };
}
