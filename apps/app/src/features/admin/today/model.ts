/** 「今天」的純計算：待辦和主動提醒排成一疊、「晚點再看」的放最後、每一行怎麼拆（測試看 tests/admin-today.test.ts）。 */
import type { TodayPage } from "@shared/admin.ts";
import type { Pic } from "@shared/content.ts";
import type { TodoButton } from "@shared/talk.ts";

export type Task = {
  key: string;
  /** 這是哪一種事：「報名待審核」。 */
  label: string;
  icon: string;
  tint: string;
  title: string;
  lines: string[];
  at: string | null;
  link: string | null;
  pic: Pic | null;
  /** 往右滑、右邊那一顆。沒有的話就是「去看看」（打開 link）。 */
  main: TodoButton | null;
  /** 往左滑、左邊那一顆；沒有的話往左滑＝晚點再看。 */
  no: TodoButton | null;
  /** 其他的選擇，放在兩顆下面。 */
  more: TodoButton[];
};

/** 新的在前面；按過「晚點再看」的照按的順序排在最後。 */
export function tasksOf(d: TodayPage, later: readonly string[] = []): Task[] {
  const list: Task[] = d.groups.flatMap((g) =>
    g.items.map((t): Task => {
      const all = t.buttons ?? [];
      const no = all.find((b) => b.tone === "no") ?? null;
      const main = all.find((b) => b.tone === "main") ?? all.find((b) => b !== no) ?? null;
      return { key: t.id, label: g.label, icon: g.icon ?? "ph-check-square-fill", tint: g.tint ?? "green", title: t.title, lines: t.lines ?? [], at: t.at, link: t.link ?? null, pic: t.pic ?? null, main, no, more: all.filter((b) => b !== no && b !== main) };
    }),
  );
  list.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const look = { decide: "ph-hand-pointing-fill", quota: "ph-gauge-fill", error: "ph-warning-fill" } as const;
  const tint = { decide: "blue", quota: "gray", error: "red" } as const;
  for (const w of d.alerts) list.push({ key: `watch:${w.kind}`, label: "提醒你", icon: look[w.group], tint: tint[w.group], title: w.label, lines: [w.note || `${w.n} 筆`], at: null, link: w.link, pic: null, main: null, no: null, more: [] });
  const wait = (t: Task) => later.lastIndexOf(t.key);
  return list.map((t, i) => ({ t, i })).sort((a, b) => wait(a.t) - wait(b.t) || a.i - b.i).map((x) => x.t);
}
/** 還有幾件。一種只給前面幾件，所以不能用清單的長度算。 */
export const leftOf = (d: TodayPage): number => d.n + d.alerts.length;
/** 「中心：向陽中心」拆成兩欄；沒有冒號的整行一起。 */
export function splitLine(line: string): { k: string; v: string } {
  const at = line.indexOf("：");
  return at > 0 && at <= 8 ? { k: line.slice(0, at), v: line.slice(at + 1).trim() } : { k: "", v: line };
}
/** 按下去以後，先把那一件從畫面拿掉。 */
export function without(d: TodayPage, key: string): TodayPage {
  const groups = d.groups.map((g) => (g.items.some((t) => t.id === key) ? { ...g, n: Math.max(0, g.n - 1), items: g.items.filter((t) => t.id !== key) } : g)).filter((g) => g.n);
  return { ...d, groups, n: groups.reduce((a, g) => a + g.n, 0) };
}
/** 手指放開時算哪一邊：滑得夠遠，或是甩得夠快。 */
export function sideOf(dx: number, vx: number, width: number): "right" | "left" | null {
  const far = Math.min(140, width * 0.32);
  if (dx > far || (dx > 40 && vx > 0.6)) return "right";
  return dx < -far || (dx < -40 && vx < -0.6) ? "left" : null;
}
