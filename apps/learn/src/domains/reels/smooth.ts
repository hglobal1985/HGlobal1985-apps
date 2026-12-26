/** 短影音順不順（杜杜龍 2026-12-27 四道保護的第四道）：每上線一版各算各的，後台看得到哪一次更新以後變慢。只有加總，不記是誰、不記哪一支。 */
import { SMOOTH_NUMS, type SmoothRow, type StageEvent, addSmooth, platOf, smoothLines, smoothNums, zeroSmooth } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, run, st, write } from "../../kernel/db.ts";
import type { Watch } from "../../kernel/sources.ts";

/** 每一版順不順：只收現在這一版送來的（舊的頁面、亂填的都不算），所以一版最多八列。 */
export async function saveSmooth(c: Ctx, list: StageEvent[], v: unknown, pad: boolean): Promise<void> {
  const sha = String(c.env.GIT_SHA ?? "").slice(0, 12);
  if (!sha || typeof v !== "string" || !v.startsWith(sha.slice(0, 7))) return;
  const sums = [zeroSmooth(), zeroSmooth()] as const;
  for (const e of list) if (e.kind === "start" || e.kind === "fail") addSmooth(sums[e.first ? 1 : 0], smoothNums(e.kind === "start" ? Math.max(0, Number(e.ms) || 0) / 1000 : null));
  const plat = pad ? "ipad" : platOf(c.req.headers.get("user-agent") ?? "");
  const mine = sums.map((x, first) => ({ sha, plat, first, since: c.now, ...x })).filter((x) => x.n + x.fails > 0);
  await write(c.events, [
    mine.length > 0 && st(
      c.events,
      `INSERT INTO reel_smooth (sha, plat, first, since, ${SMOOTH_NUMS.join(", ")}) SELECT ${["sha", "plat", "first", "since", ...SMOOTH_NUMS].map((k) => `json_extract(j.value, '$.${k}')`).join(", ")} FROM json_each(?) j WHERE true
       ON CONFLICT(sha, plat, first) DO UPDATE SET ${SMOOTH_NUMS.map((k) => `${k} = ${k} + excluded.${k}`).join(", ")}`,
      JSON.stringify(mine),
    ),
  ]);
}
/** 只留最近三十版。 */
export const trimSmooth = (b: Base) => run(b.events, "DELETE FROM reel_smooth WHERE sha NOT IN (SELECT sha FROM reel_smooth GROUP BY sha ORDER BY MIN(since) DESC LIMIT 30)");

/** 每一版的加總（最多三十版、每版八列），和版本的說明。 */
export async function smoothOf(b: Base): Promise<{ rows: SmoothRow[]; notes: Record<string, string> }> {
  const [list, notes] = await Promise.all([rows<SmoothRow>(b.events, "SELECT * FROM reel_smooth"), rows<{ sha: string; note: string }>(b.db, "SELECT sha, note FROM releases ORDER BY at DESC LIMIT 30")]);
  return { rows: list, notes: Object.fromEntries(notes.map((x) => [x.sha.slice(0, 12), x.note])) };
}
/** 最新的一版比前一版明顯變慢：一版只提醒一次。 */
export const smoothWatch: Watch = {
  kind: "reels-slow", group: "error", label: "更新以後短影音變慢", desc: "網站更新以後滑了一百次以上，等太久的比更新以前多很多；一次更新只提醒一次", link: "/admin/reels-stats", title: () => "更新以後，短影音滑起來變慢了",
  run: async (b) => {
    const { rows: list, notes } = await smoothOf(b);
    const x = smoothLines(list, notes, "all")[0];
    return x?.bad ? [{ k: x.sha, label: `每 100 次有 ${x.slow} 次等太久${x.note ? `（${x.note.split("\n")[0]}）` : ""}` }] : [];
  },
};
