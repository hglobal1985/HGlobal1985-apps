/** 健康看板（GET /admin/health）：最上面一排燈，下面是速度、錯誤、自動做的事、每一款 App。 */
import type { Base } from "../../kernel/base.ts";
import { type AppState, type Check, type CronState, type HealthPage, iso, type JobState, type Light, type MishapLine, type SiteError, SPEED_GOAL, SPEED_KINDS, type SpeedLine, worst } from "../../shared.ts";
import { appStates } from "./apps.ts";
import { siteErrors } from "./errors.ts";
import { speedLines } from "./speed.ts";
import { cronStates, jobStates } from "./work.ts";

type Parts = { speed: SpeedLine[]; mishaps: MishapLine[]; errors: SiteError[]; crons: CronState[]; jobs: JobState[]; apps: AppState[] };
/** 會員感受到的速度合成一盞燈：哪幾種比目標慢就寫出來，最慢的先寫。 */
function speedCheck(list: readonly SpeedLine[]): Check {
  const known = list.filter((s) => s.half !== null);
  const slow = known.filter((s) => s.state !== "ok").sort((a, b) => b.half! / SPEED_GOAL[b.kind][0] - a.half! / SPEED_GOAL[a.kind][0]);
  const say = slow.slice(0, 3).map((s) => `${SPEED_KINDS[s.kind]} ${s.half!.toFixed(1)} 秒（目標 ${SPEED_GOAL[s.kind][0]} 秒）`).join("、");
  const text = !known.length ? "這幾天還沒有人量到" : slow.length ? `${say}${slow.length > 3 ? `，還有 ${slow.length - 3} 種` : ""}` : `量到的 ${known.length} 種都在目標以內`;
  return { key: "speed", label: "會員感受到的速度", state: known.length ? worst(known.map((s) => s.state)) : "unknown", text };
}
/** 一排燈（純計算）。 */
export function checksOf(p: Parts, extra: readonly Check[] = []): Check[] {
  const open = p.errors.filter((e) => !e.done);
  const today = open.reduce((a, e) => a + e.today, 0);
  const down = p.apps.filter((a) => a.state !== "ok");
  const lateCrons = p.crons.filter((c) => c.state === "bad");
  const stuck = p.jobs.reduce((a, j) => a + j.fail, 0);
  const work: Light = lateCrons.length ? "bad" : stuck ? "warn" : "ok";
  return [
    { key: "apps", label: "每一款 App", state: worst(p.apps.map((a) => a.state)), text: down.length ? down.map((a) => `${a.name}：${a.text}`).join("；") : "都有回答" },
    speedCheck(p.speed),
    { key: "errors", label: "錯誤", state: open.length ? (today > 50 ? "bad" : "warn") : "ok", text: open.length ? `${open.length} 種還沒處理，今天 ${today} 次` : "這七天沒有還沒處理的錯誤" },
    { key: "work", label: "自動做的事", state: work, text: [lateCrons.length && `${lateCrons.length} 件沒有照時間做完`, stuck && `${stuck} 件工作失敗了`].filter(Boolean).join("、") || `${p.crons.length} 件都照時間做完` },
    ...extra,
  ];
}
/** 別的檔案（花費、備份、還原演練）的燈：每一個自己算、壞一個不影響其他。 */
type Lamp = { key: string; label: string; ask: (b: Base) => Promise<Check> };
export async function healthPage(b: Base, lamps: readonly Lamp[]): Promise<HealthPage> {
  const [{ speed, mishaps }, errors, crons, jobs, apps, ...extra] = await Promise.all([
    speedLines(b), siteErrors(b), cronStates(b), jobStates(b), appStates(b),
    ...lamps.map((l) => l.ask(b).catch((): Check => ({ key: l.key, label: l.label, state: "unknown", text: "現在讀不到，等一下再看" }))),
  ]);
  const parts = { speed, mishaps, errors, crons, jobs, apps };
  return { at: iso(b.ms), checks: checksOf(parts, extra), ...parts };
}
