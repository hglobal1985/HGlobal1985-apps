/**
 * LINE 下方選單「容量統計」（杜杜龍 2026-12-16，已綁定的人第一格）：用文字＋emoji 排版回覆雲端容量統計：
 * 各類檔案的數量、大小、佔總容量的百分比；總容量、已使用、剩餘容量；容量來源（最高獎銜的容量、年資幾年加多少）；加碼容量（特別指定多給的）；
 * 鼓勵完成下一個獎銜可以多拿多少 GB。排版每一項分兩行、不用空格（杜杜龍 2026-12-16：手機上一行太長會被折斷）。容量規則一律用 core/locker-quota.ts 的 quotaFor（和 App 顯示的同一份）。
 */
import type { D1Database, Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";
import { ranks } from "./core/base.ts";
import { quotaFor, tierQuota } from "./core/locker-quota.ts";
import { isFounder } from "./core/founder.ts";

/** 「容量統計」這幾個字（下方選單按了會送出）。 */
export const isQuotaWord = (t: string) => /^\s*(容量統計|容量|雲端容量|空間)\s*$/.test(t);

const GB = 1024 ** 3;
/** 1.2GB／350MB／12KB（不加空格，手機上比較不會折行）。 */
export function sizeText(bytes: number): string {
  if (bytes >= GB) return `${Math.round((bytes / GB) * 10) / 10}GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)}MB`;
  if (bytes > 0) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return "0";
}
const gbText = (gb: number) => (gb >= 1 || gb <= 0 ? `${Math.round(gb * 10) / 10}GB` : `${Math.round(gb * 1024)}MB`);
const pct = (part: number, whole: number) => (whole > 0 ? `${part > 0 && part / whole < 0.01 ? "<1" : Math.round((part / whole) * 100)}%` : "");

const KINDS = [
  { key: "image", emoji: "📸", name: "照片", unit: "張" },
  { key: "video", emoji: "🎬", name: "影片", unit: "支" },
  { key: "audio", emoji: "🎵", name: "音檔", unit: "個" },
  { key: "file", emoji: "📄", name: "檔案", unit: "個" },
  { key: "link", emoji: "🔗", name: "連結", unit: "個" },
] as const;

export async function quotaStatsText(env: Env, db: D1Database, sub: string, hello: string): Promise<string> {
  const [q, t, founder, rows, rankMap, app] = await Promise.all([
    quotaFor(env, db, sub),
    tierQuota(env, db, sub),
    isFounder(db, sub),
    db
      .prepare("SELECT CASE WHEN kind = 'file' AND mime LIKE 'audio/%' THEN 'audio' ELSE kind END AS k, COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM locker_items WHERE owner_sub = ? GROUP BY k")
      .bind(sub)
      .all<{ k: string; n: number; b: number }>()
      .then((r) => r.results),
    ranks(db),
    loadConfig(db).then((c) => c.app),
  ]);
  const used = rows.reduce((n, r) => n + r.b, 0);
  const unlimited = q.source !== "none" && q.gb === 0;
  const total = q.gb * GB;
  const base = unlimited || q.source === "none" ? used : total;
  const lines: string[] = [`📊 ${hello ? `${hello}的` : ""}雲端`, ""];
  const byKind = new Map(rows.map((r) => [r.k, r]));
  // 每一類兩行：第一行圖示＋名稱，第二行「數量｜大小｜百分比」；連結沒有大小，一行就好（杜杜龍 2026-12-16）。
  const kindLines = KINDS.filter((k) => byKind.get(k.key)?.n).flatMap((k) => {
    const r = byKind.get(k.key)!;
    if (k.key === "link" || r.b <= 0) return [`${k.emoji} ${k.name} ${r.n} ${k.unit}`];
    return [`${k.emoji} ${k.name}`, `${r.n}${k.unit}｜${sizeText(r.b)}｜${pct(r.b, base)}`];
  });
  lines.push(...(kindLines.length ? kindLines : ["📭 還沒有任何檔案"]), "");
  if (q.source === "none") {
    lines.push("🔒 目前的獎銜還不能使用儲存櫃");
  } else if (unlimited) {
    lines.push("💾 總容量：不限", `📦 已使用：${sizeText(used)}`);
  } else {
    lines.push(`💾 總容量：${gbText(q.gb)}`, `📦 已使用：${sizeText(used)}（${pct(used, total) || "0%"}）`, `✨ 剩餘：${sizeText(Math.max(0, total - used))}`);
  }
  // 容量來源（杜杜龍 2026-12-16）：最高獎銜的應得容量（不逐階列）、年資幾年加多少；特別指定或創辦人多給的放「加碼容量」。
  const rankName = (code?: string) => (code ? (rankMap.get(code)?.name ?? code) : "");
  const tierGb = t.source === "tier" ? t.gb : 0;
  lines.push("", "🎁 容量來源", "🏅 獎銜", t.source === "tier" ? `${rankName(t.myRank) || rankName(t.rank)}｜${t.baseGb ? gbText(t.baseGb) : "不限"}` : `${rankName(t.myRank) || "未取得"}｜0GB`, "⭐ 年資", `${t.level ?? 0}年｜${gbText(t.source === "tier" ? (t.bonusGb ?? 0) : 0)}`);
  const extra = founder ? "不限（寰宇創辦人）" : q.source === "override" ? (q.gb === 0 ? "不限（特別指定）" : q.gb > tierGb && tierGb > 0 ? `+${gbText(q.gb - tierGb)}（特別指定）` : `特別指定 ${gbText(q.gb)}`) : "無";
  lines.push("", "🌟 加碼容量", extra);
  // 鼓勵：完成下一個獎銜可以多拿多少（依獎銜分級的下一級）
  const tiers = app.lockerTiers.map((x) => ({ ...x, order: rankMap.get(x.rank)?.order, name: rankName(x.rank) })).filter((x): x is typeof x & { order: number } => x.order !== undefined).sort((a, b) => a.order - b.order);
  const curOrder = q.source === "tier" ? rankMap.get(q.rank ?? "")?.order : undefined;
  const next = q.source === "tier" ? tiers.find((x) => curOrder !== undefined && x.order > curOrder) : q.source === "none" ? tiers[0] : undefined;
  if (next && !unlimited) {
    lines.push("");
    if (next.gb === 0) lines.push(`🚀 完成下一個獎銜「${next.name}」，容量就變成不限！一起加油 💪`);
    else {
      const after = next.gb + (q.bonusGb ?? 0);
      const more = q.source === "tier" ? next.gb - (q.baseGb ?? 0) : after;
      lines.push(`🚀 完成下一個獎銜「${next.name}」，容量升級到 ${gbText(after)}（多 ${gbText(more)}）！一起加油 💪`);
    }
  }
  return lines.join("\n");
}
