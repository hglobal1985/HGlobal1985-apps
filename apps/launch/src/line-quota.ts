/**
 * LINE 下方選單「容量統計」（杜杜龍 2026-12-16，已綁定的人第一格）：用文字＋emoji 排版回覆雲端容量統計：
 * 各類檔案的數量、大小、佔總容量的百分比；總容量、已使用、剩餘容量；容量來源（獎銜 X GB＋年資等級 X GB）；
 * 鼓勵完成下一個獎銜可以多拿多少 GB。容量規則一律用 core/locker-quota.ts 的 quotaFor（和 App 顯示的同一份）。
 */
import type { D1Database, Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";
import { ranks } from "./core/base.ts";
import { quotaFor } from "./core/locker-quota.ts";

/** 「容量統計」這幾個字（下方選單按了會送出）。 */
export const isQuotaWord = (t: string) => /^\s*(容量統計|容量|雲端容量|空間)\s*$/.test(t);

const GB = 1024 ** 3;
/** 1.2 GB／350 MB／12 KB。 */
export function sizeText(bytes: number): string {
  if (bytes >= GB) return `${Math.round((bytes / GB) * 10) / 10} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  if (bytes > 0) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return "0";
}
const gbText = (gb: number) => (gb >= 1 ? `${Math.round(gb * 10) / 10} GB` : `${Math.round(gb * 1024)} MB`);
const pct = (part: number, whole: number) => (whole > 0 ? `${part > 0 && part / whole < 0.01 ? "<1" : Math.round((part / whole) * 100)}%` : "");

const KINDS = [
  { key: "image", emoji: "📸", name: "照片", unit: "張" },
  { key: "video", emoji: "🎬", name: "影片", unit: "支" },
  { key: "audio", emoji: "🎵", name: "音檔", unit: "個" },
  { key: "file", emoji: "📄", name: "檔案", unit: "個" },
  { key: "link", emoji: "🔗", name: "連結", unit: "個" },
] as const;

export async function quotaStatsText(env: Env, db: D1Database, sub: string, hello: string): Promise<string> {
  const [q, rows, rankMap, app] = await Promise.all([
    quotaFor(env, db, sub),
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
  const lines: string[] = [`📊 ${hello ? `${hello}的` : ""}雲端容量統計`, ""];
  const byKind = new Map(rows.map((r) => [r.k, r]));
  const kindLines = KINDS.filter((k) => byKind.get(k.key)?.n).map((k) => {
    const r = byKind.get(k.key)!;
    return `${k.emoji} ${k.name} ${r.n} ${k.unit}${r.b > 0 ? `｜${sizeText(r.b)}｜${pct(r.b, base)}` : ""}`;
  });
  lines.push(...(kindLines.length ? kindLines : ["📭 還沒有任何檔案"]), "");
  if (q.source === "none") {
    lines.push("🔒 目前的獎銜還不能使用儲存櫃");
  } else if (unlimited) {
    lines.push("💾 總容量：不限", `📦 已使用：${sizeText(used)}`);
  } else {
    lines.push(`💾 總容量：${gbText(q.gb)}`, `📦 已使用：${sizeText(used)}（${pct(used, total) || "0%"}）`, `✨ 剩餘容量：${sizeText(Math.max(0, total - used))}`);
  }
  // 容量來源：獎銜＋年資等級（特殊指定、創辦人另外寫）
  lines.push("", "🎁 容量來源");
  if (q.source === "tier") {
    lines.push(`🏅 獎銜（${rankMap.get(q.rank ?? "")?.name ?? q.rank}）${q.baseGb ? gbText(q.baseGb) : "不限"}`, `⭐ 年資等級 ${q.level ?? 0} 級 +${gbText(q.bonusGb ?? 0)}`);
  } else if (q.source === "override") lines.push("🌟 特別指定容量");
  // 鼓勵：完成下一個獎銜可以多拿多少（依獎銜分級的下一級）
  const tiers = app.lockerTiers.map((t) => ({ ...t, order: rankMap.get(t.rank)?.order, name: rankMap.get(t.rank)?.name ?? t.rank })).filter((t): t is typeof t & { order: number } => t.order !== undefined).sort((a, b) => a.order - b.order);
  const curOrder = q.source === "tier" ? rankMap.get(q.rank ?? "")?.order : undefined;
  const next = q.source === "tier" ? tiers.find((t) => curOrder !== undefined && t.order > curOrder) : q.source === "none" ? tiers[0] : undefined;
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
