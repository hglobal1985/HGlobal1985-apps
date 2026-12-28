/** 後台：「AI 中心」（用哪一種、今天用了多少、上限）和「AI 使用次數」（每一級獎銜一天幾次、單獨給某一位）。 */
import { AI_FREE_DAILY, AI_JOBS, AI_MODELS, AI_USES, type AiExtra, type AiJob, type AiUse, type AiUseRules, type AiUsesView, type AiView, CLAUDE_FREE_USD, NO_LIMIT, aiModel, extraUsd, isAiJob, isAiUse, ASK_NOTICE_MAX, isAskBy, neuronsUsd } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { spendStop } from "../../kernel/spend.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { ask, engineOf, restOf } from "./ask.ts";
import { claudeOn, spendMonth } from "./claude.ts";
import { AiStopped, monthOver, resumesAt, today, usageDay } from "./gate.ts";

const keys = Object.keys(AI_USES) as AiUse[];

// ───────────── AI 使用次數 ─────────────
async function extrasOf(c: Ctx): Promise<AiExtra[]> {
  const list = await rows<{ member_id: string; kind: string; n: number; note: string }>(c.db, "SELECT member_id, kind, n, note FROM ai_extras ORDER BY updated_at DESC LIMIT 500");
  const cards = await c.roster.cards([...new Set(list.map((r) => r.member_id))]);
  return list.filter((r) => isAiUse(r.kind)).map((r) => {
    const x = cards.get(r.member_id);
    return { member: r.member_id, name: x?.name ?? "（找不到這位會員）", avatar: x?.avatar ?? null, rank: x?.rankName ?? "", center: x?.center?.name ?? "", use: r.kind as AiUse, n: r.n, note: r.note };
  });
}
import { countDay } from "./uses.ts";

export async function usesView(c: Ctx): Promise<AiUsesView> {
  const [{ value, ver }, steps, sums, extras] = await Promise.all([
    loadSetting(c, "aiUses"),
    ranksOf(c),
    rows<{ kind: string; n: number; people: number }>(c.db, "SELECT kind, SUM(n) n, COUNT(*) people FROM ai_uses WHERE day = ? AND n > 0 GROUP BY kind", await countDay(c)),
    extrasOf(c),
  ]);
  const sum = (k: AiUse) => sums.find((x) => x.kind === k);
  return {
    ver, rules: value, extras,
    uses: keys.map((key) => ({ key, ...AI_USES[key], today: Math.round((sum(key)?.n ?? 0) * 10) / 10, people: sum(key)?.people ?? 0 })),
    ranks: [...steps].sort((a, b) => a.level - b.level).map((r) => ({ code: r.code, name: r.name })),
  };
}
export async function saveUses(c: Ctx): Promise<AiUsesView & { undo: UndoInfo }> {
  const b = await c.body<{ ver?: number; change?: Partial<AiUseRules> }>();
  const change = Object.fromEntries(Object.entries(b.change ?? {}).filter(([k]) => isAiUse(k)));
  if (!Object.keys(change).length) return fail(400, "bad_input", "沒有要改的內容");
  const { undo } = await saveSetting(c, "aiUses", change, b.ver, "已儲存", `改了「${Object.keys(change).map((k) => AI_USES[k as AiUse].label).join("」「")}」的次數`);
  return { ...(await usesView(c)), undo };
}
type ExtraRow = { member: string; use: AiUse; n: number | null; note: string };
const putExtra = (c: Ctx, x: ExtraRow) =>
  x.n === null
    ? st(c.db, "DELETE FROM ai_extras WHERE member_id = ? AND kind = ?", x.member, x.use)
    : st(c.db, "INSERT INTO ai_extras (member_id, kind, n, note, by_id, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(member_id, kind) DO UPDATE SET n = ?3, note = ?4, by_id = ?5, updated_at = ?6", x.member, x.use, x.n, x.note, c.me.id, c.now);
/** 單獨給某一位：n＝每天多給多少，-1＝不限，null＝拿掉。 */
export async function saveExtra(c: Ctx): Promise<{ extras: AiExtra[]; undo: UndoInfo }> {
  const b = await c.body<Partial<ExtraRow>>();
  const card = b.member ? await c.roster.card(String(b.member)) : null;
  if (!card) return notFound("這位會員");
  if (!isAiUse(b.use)) return fail(400, "bad_input", "請選一種 AI 功能");
  const n = b.n === null || b.n === 0 ? null : Number(b.n) < 0 ? NO_LIMIT : Math.min(1000, Math.round(Number(b.n)));
  if (Number.isNaN(n)) return fail(400, "bad_input", "請填每天多給幾次");
  const was = await row<{ n: number; note: string }>(c.db, "SELECT n, note FROM ai_extras WHERE member_id = ? AND kind = ?", card.id, b.use);
  const u = AI_USES[b.use];
  const back = undoable(c, "ai.extra", n === null ? "已拿掉" : "已儲存", { member: card.id, use: b.use, n: was?.n ?? null, note: was?.note ?? "" } satisfies ExtraRow);
  await write(c.db, [putExtra(c, { member: card.id, use: b.use, n, note: String(b.note ?? "").trim().slice(0, 100) }), audit(c, "ai.extra", "member", card.id, `「${u.label}」${n === null ? "拿掉單獨給的" : n === NO_LIMIT ? "不限" : `每天多 ${n} ${u.unit}`}`), back.stmt]);
  return { extras: await extrasOf(c), undo: back.undo };
}
export const undoExtra = async (c: Ctx, d: ExtraRow): Promise<void> => void (await write(c.db, [putExtra(c, d)]));

// ───────────── AI 中心 ─────────────
export async function aiView(c: Ctx): Promise<AiView> {
  const [{ value: r, ver }, off, t, over, spend, perJob] = await Promise.all([
    loadSetting(c, "ai"),
    spendStop(c, "ai"),
    today(c),
    monthOver(c),
    row<{ total: number; month: number }>(c.db, "SELECT COALESCE(SUM(micro_usd), 0) total, COALESCE(SUM(CASE WHEN month = ? THEN micro_usd END), 0) month FROM ai_spend", spendMonth(c)),
    rows<{ job: string; n: number; neurons: number }>(c.db, "SELECT job, n, neurons FROM ai_job_days WHERE day = ?", usageDay(c)),
  ]);
  const jobs = Object.keys(AI_JOBS) as AiJob[];
  const [rest, by] = await Promise.all([restOf(c, "ask"), Promise.all(jobs.map((k) => engineOf(c, k)))]);
  return {
    ver, mode: r.mode, effort: r.effort, autoReturn: r.autoReturn, offAt: r.offAt, offWhy: r.offWhy, claudeReady: !!c.env.ANTHROPIC_API_KEY,
    ask: { by: r.askBy, chars: r.askChars, rest, notice: r.askNotice },
    daily: { ...t, free: AI_FREE_DAILY, resumesAt: resumesAt(c) },
    month: { usd: neuronsUsd(over), capUsd: r.monthUsd, off },
    claude: { month: (spend?.month ?? 0) / 1e6, total: (spend?.total ?? 0) / 1e6, free: CLAUDE_FREE_USD },
    jobs: jobs.map((key, i) => {
      const j = AI_JOBS[key];
      const model = r.models[key] ?? j.model;
      const on = by[i]!;
      const did = perJob.find((x) => x.job === key);
      return {
        key, label: j.label, desc: j.desc, model, claude: j.claude, now: on === "rest" ? "等 Claude 的額度恢復" : (aiModel(on === "cloudflare" ? model : on.claude)?.name ?? model),
        choices: AI_MODELS.filter((m) => m.kind === j.kind && m.neurons).map((m) => ({ id: m.id, name: m.name, note: m.note })),
        today: { n: did?.n ?? 0, neurons: Math.round(did?.neurons ?? 0) },
      };
    }),
  };
}
type AiChange = { mode?: "claude" | "cloudflare"; effort?: string; autoReturn?: boolean; models?: Record<string, string>; askBy?: string; askChars?: number; askNotice?: string; daily?: number; monthUsd?: number };
export async function saveAi(c: Ctx): Promise<AiView & { undo: UndoInfo }> {
  const b = await c.body<{ ver?: number; change?: AiChange; /** 畫面上寫的「一天最多可能多花、一個月最多可能多花」。 */ agree?: { day: number; month: number } }>();
  const had = await loadSetting(c, "ai");
  const x = b.change ?? {};
  const change: Record<string, unknown> = {};
  const said: string[] = [];
  if (x.mode && x.mode !== had.value.mode) {
    if (x.mode === "claude" && !c.env.ANTHROPIC_API_KEY) return fail(409, "no_key", "還沒有設定 Claude 的金鑰，請先到 Cloudflare 後台加上");
    // 人自己切換的：清掉「自動換走」的記號，之後不會自動換回來。
    Object.assign(change, { mode: x.mode, offAt: "", offWhy: "" });
    said.push(x.mode === "claude" ? "改用 Claude" : "改用 Cloudflare");
  }
  if (x.effort !== undefined) (change.effort = x.effort), said.push("Claude 想多仔細");
  if (x.autoReturn !== undefined) (change.autoReturn = x.autoReturn), said.push(x.autoReturn ? "額度恢復自動換回 Claude" : "額度恢復不自動換回");
  if (x.models) (change.models = { ...had.value.models, ...Object.fromEntries(Object.entries(x.models).filter(([k]) => isAiJob(k))) }), said.push("各項工作的模型");
  if (x.askBy !== undefined) {
    if (!isAskBy(x.askBy)) return fail(400, "bad_input", "沒有這個選項");
    (change.askBy = x.askBy), said.push(`問 AI 改用 ${x.askBy === "cloudflare" ? "Cloudflare" : aiModel(x.askBy)!.name}`);
  }
  if (x.askChars !== undefined) (change.askChars = Math.round(Number(x.askChars)) || had.value.askChars), said.push(`問 AI 一題最多讀 ${change.askChars as number} 個字`);
  if (x.askNotice !== undefined) {
    const text = String(x.askNotice).trim();
    if (text.length > ASK_NOTICE_MAX) return fail(400, "long", `公告最多 ${ASK_NOTICE_MAX} 個字`);
    (change.askNotice = text), said.push(text ? `AI 聊天室公告改成「${text}」` : "拿掉 AI 聊天室公告");
  }
  const daily = x.daily ?? had.value.daily;
  const monthUsd = x.monthUsd ?? had.value.monthUsd;
  if (daily !== had.value.daily) (change.daily = daily), said.push(`每日上限 ${had.value.daily} → ${daily} 點`);
  if (monthUsd !== had.value.monthUsd) (change.monthUsd = monthUsd), said.push(`每月最多多花 US$${had.value.monthUsd} → US$${monthUsd}`);
  // 會多花錢的修改：畫面上寫的金額和伺服器算的要一樣，才算他看過。
  const raise = extraUsd(daily) > extraUsd(had.value.daily) || monthUsd > had.value.monthUsd;
  if (raise && (b.agree?.day !== extraUsd(daily) || b.agree?.month !== monthUsd)) return fail(409, "agree", `這樣一天最多可能多花 US$${extraUsd(daily).toFixed(2)}、一個月最多 US$${monthUsd}，請先確認金額`, { day: extraUsd(daily), month: monthUsd });
  if (!said.length) return fail(400, "bad_input", "沒有要改的內容");
  const { undo } = await saveSetting(c, "ai", change, b.ver, "已儲存", said.join("、"));
  return { ...(await aiView(c)), undo };
}
/** 試一下現在用的 AI 通不通。 */
export async function tryAi(c: Ctx): Promise<{ ok: boolean; text: string; ms: number; by: string }> {
  const from = Date.now();
  const by = (await claudeOn(c)) ? "Claude" : "Cloudflare";
  try {
    const text = await ask(c, { job: "words", prompt: "只回兩個字：可以", maxTokens: 20 });
    return { ok: true, text: text.slice(0, 100), ms: Date.now() - from, by };
  } catch (e) {
    return { ok: false, text: e instanceof AiStopped ? e.message : `沒有成功：${String((e as Error)?.message ?? e).slice(0, 120)}`, ms: Date.now() - from, by };
  }
}
