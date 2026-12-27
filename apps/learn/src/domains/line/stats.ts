/** 「容量統計」的回覆：每一種存了多少、總容量怎麼來的、下一個獎銜可以多拿多少。每一行短短的，手機上不會折斷。 */
import { bytesText, gbText, quotaByRank, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type Owner, ownerOf } from "../locker/quota.ts";
import type { Me } from "./me.ts";
import { groupOf } from "./summary.ts";
import { pick } from "./words.ts";

const GB = 1024 ** 3;
const KINDS = [["image", "📸 照片", "張"], ["video", "🎬 影片", "支"], ["audio", "🎵 音檔", "個"], ["file", "📄 檔案", "個"], ["link", "🔗 連結", "個"]] as const;
/** 不加空格，一行才放得下。gbText(0) 是「不限」，這裡的 0 就是 0。 */
const size = (n: number): string => (n > 0 ? bytesText(n).replace(" ", "") : "0");
const space = (gb: number): string => (gb > 0 ? gbText(gb).replace(" ", "") : "0GB");
const percent = (n: number, all: number): string => (all <= 0 ? "" : n > 0 && n / all < 0.01 ? "<1%" : `${Math.round((n / all) * 100)}%`);

export async function statsText(b: Base, me: Me): Promise<string> {
  const [owner, sums] = await Promise.all([
    ownerOf(b, me.id).catch(() => null),
    rows<{ kind: string; n: number; size: number }>(b.db, "SELECT kind, COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS size FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL GROUP BY kind", me.id),
  ]);
  const by = new Map<string, { n: number; size: number }>();
  for (const r of sums) {
    const k = by.get(groupOf(r.kind)) ?? { n: 0, size: 0 };
    by.set(groupOf(r.kind), { n: k.n + r.n, size: k.size + r.size });
  }
  const used = sums.reduce((n, r) => n + r.size, 0);
  const title = `📊 ${me.hello ? `${me.hello}的` : ""}雲端`;
  // 會員中心這次沒有回答：不知道容量多少，不可以寫成「不限」或「不能用」。
  if (!owner) return [title, "", `📦 已使用${size(used)}`, "⏳ 總容量暫時查不到", "檔案都在，請過 3 分鐘再按一次「容量統計」"].join("\n");
  const total = (owner.quota.gb ?? 0) * GB;
  const kinds = KINDS.flatMap(([k, name, unit]) => {
    const x = by.get(k);
    if (!x) return [];
    return x.size > 0 && k !== "link" ? [name, `${x.n}${unit}｜${size(x.size)}｜${percent(x.size, total || used)}`] : [`${name} ${x.n} ${unit}`];
  });
  return [title, "", ...(kinds.length ? kinds : ["📭 還沒有任何檔案"]), "", ...(await quotaLines(b, owner, used))].join("\n");
}

async function quotaLines(b: Base, o: Owner, used: number): Promise<string[]> {
  const [{ tiers, bonus }, steps] = await Promise.all([b.settings("locker"), ranksOf(b)]);
  const q = o.quota;
  const levelOf = (code: string): number | undefined => steps.find((s) => s.code === code)?.level;
  const total = (q.gb ?? 0) * GB;
  const sum = q.gb === null ? ["🔒 目前的獎銜還不能使用雲端檔案"] : q.gb === 0 ? ["💾 總容量不限", `📦 已使用${size(used)}`] : [`💾 總容量${space(q.gb)}`, `📦 已使用${size(used)}（${percent(used, total) || "0%"}）`, `✨ 剩餘${size(Math.max(0, total - used))}`];
  // 照獎銜本來應該有多少：另外指定的、創辦人的也算出來，才看得出多給了多少。
  const own = quotaByRank(tiers, bonus, levelOf, { level: o.card.rankLevel, since: o.card.since, today: twDay(b.ms) });
  const extra = q.from === "founder" ? "不限（寰宇系統創辦人）" : q.from !== "given" ? "無" : q.gb === 0 ? "不限（特別指定）" : own.gb && q.gb! > own.gb ? `+${space(q.gb! - own.gb)}（特別指定）` : `特別指定 ${space(q.gb!)}`;
  const from = ["🏅 獎銜", `${o.card.rankName ?? "未取得"}｜${own.gb === null ? "0GB" : own.base ? space(own.base) : "不限"}`, "⭐ 年資", `${own.level ?? 0}年｜${space(own.bonus ?? 0)}`, "🎁 加碼容量", extra];
  const ladder = tiers.flatMap((t) => (levelOf(t.rank) === undefined ? [] : [{ gb: t.gb, level: levelOf(t.rank)!, name: steps.find((s) => s.code === t.rank)!.name }])).sort((a, z) => a.level - z.level);
  const next = q.from === "rank" && q.gb !== 0 ? ladder.find((t) => t.level > (levelOf(q.rank ?? "") ?? 0)) : q.from === "none" ? ladder[0] : undefined;
  const cheer = next && nextCheer(next.name, next.gb === 0 ? null : { more: space(next.gb - (q.base ?? 0)), after: space(next.gb + (q.bonus ?? 0)) });
  return ["====容量總計====", ...sum, "", "====容量來源====", ...from, ...(cheer ? ["", "====下個獎銜====", cheer] : [])];
}

const LEAD = ["🚀", "🌈", "🔥", "✨", "🌟", "💎", "🎯", "🏆"];
const DO = ["完成下一個獎銜", "達成下一個獎銜", "晉升", "衝上", "邁向", "拿下"];
const TAIL = ["一起加油 💪", "我們一起往前衝 🏃", "你一定做得到 👍", "期待你的好消息 🎉", "團隊都在為你加油 📣", "每一步都算數 👣", "夢想就在前面 🌄", "堅持就是勝利 🙌", "相信自己 ❤️", "下一個舞台等你 🎤"];
/** 下一個獎銜的鼓勵：每次都不太一樣。gain 是 null＝下一級容量不限。 */
export function nextCheer(name: string, gain: { more: string; after: string } | null): string {
  const what = gain
    ? pick([`容量升級+${gain.more}（共${gain.after}）`, `容量再多${gain.more}，變成${gain.after}`, `雲端加碼${gain.more}（共${gain.after}）`, `可以多存${gain.more}（共${gain.after}）`])
    : pick(["容量就變成不限", "雲端空間直接不限", "從此容量不限"]);
  return `${pick(LEAD)} ${pick(DO)}「${name}」，${what}，${pick(TAIL)}`;
}
