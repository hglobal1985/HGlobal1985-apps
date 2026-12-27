/** 「今天」的純計算：待辦和主動提醒排成一疊、「晚點再看」的放最後、每一行怎麼拆（測試看 tests/admin-today.test.ts）。 */
import type { TodayPage } from "@shared/admin.ts";
import type { Pic } from "@shared/content.ts";
import type { TodoButton, TodoGroup } from "@shared/talk.ts";

export type Task = {
  key: string;
  kind: string;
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

/** 一種待辦裡的每一件。 */
export const tasksIn = (g: TodoGroup): Task[] =>
  g.items.map((t) => {
    const all = t.buttons ?? [];
    const no = all.find((b) => b.tone === "no") ?? null;
    const main = all.find((b) => b.tone === "main") ?? all.find((b) => b !== no) ?? null;
    return { key: t.id, kind: g.kind, label: g.label, icon: g.icon ?? "ph-check-square-fill", tint: g.tint ?? "main", title: t.title, lines: t.lines ?? [], at: t.at, link: t.link ?? null, pic: t.pic ?? null, main, no, more: all.filter((b) => b !== no && b !== main) };
  });
/** 新的在前面；按過「晚點再看」的照按的順序排在最後。 */
export function tasksOf(d: TodayPage, later: readonly string[] = []): Task[] {
  const list: Task[] = d.groups.flatMap(tasksIn);
  list.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const look = { decide: "ph-hand-tap-fill", quota: "ph-gauge-fill", error: "ph-warning-fill" } as const;
  const tint = { decide: "blue", quota: "gray", error: "red" } as const;
  for (const w of d.alerts) list.push({ key: `watch:${w.kind}`, kind: "watch", label: "提醒你", icon: look[w.group], tint: tint[w.group], title: w.label, lines: [w.note || `${w.n} 筆`], at: null, link: w.link, pic: null, main: w.fix ? { label: w.fix, path: `/admin/watches/${w.kind}/fix` } : null, no: null, more: [] });
  const wait = (t: Task) => later.lastIndexOf(t.key);
  return list.map((t, i) => ({ t, i })).sort((a, b) => wait(a.t) - wait(b.t) || a.i - b.i).map((x) => x.t);
}
/** 可以和這一件一起按的（含自己）：同一種、主要那一顆一樣、不用先填一句話。只有自己就不用。 */
export function alike(list: readonly Task[], t: Task | undefined): Task[] {
  if (!t?.main || t.main.ask) return [];
  const same = list.filter((x) => x.kind === t.kind && x.main && !x.main.ask && x.main.label === t.main!.label);
  return same.length > 1 ? same : [];
}
/** 有很多件、可以一次處理完的那幾種：勾好一起按，或是換到專門的那一頁。 */
export type Pack = Pick<Task, "kind" | "label" | "icon" | "tint"> & { n: number; list: Task[]; link: string | null };
export function packsOf(d: TodayPage, list: readonly Task[]): Pack[] {
  return d.groups.flatMap((g) => {
    const mine = list.filter((t) => t.kind === g.kind);
    const same = mine.map((t) => alike(mine, t)).find((x) => x.length) ?? [];
    const head = mine[0];
    return head && g.n > 1 && (same.length || g.link) ? [{ kind: g.kind, label: head.label, icon: head.icon, tint: head.tint, n: g.n, list: same, link: same.length ? null : (g.link ?? null) }] : [];
  });
}
export type Call = { method: "POST" | "PUT" | "DELETE"; path: string; body: Record<string, unknown>; keys: string[] };
/** 很多件一起按，要送哪幾次：說好可以合起來的（many）把 body.ids 接在一起，其他的一件送一次。 */
export function callsOf(list: readonly { key: string; b: TodoButton }[], extra: Record<string, string> = {}): Call[] {
  const out = new Map<string, Call>();
  for (const { key, b } of list) {
    const { ids, ...rest } = { ...b.body, ...extra } as Record<string, unknown>;
    const at = b.many ? JSON.stringify([b.method, b.path, rest]) : key;
    const had = out.get(at);
    if (!had) out.set(at, { method: b.method ?? "POST", path: b.path, body: { ...b.body, ...extra }, keys: [key] });
    else {
      had.body.ids = [...(had.body.ids as unknown[]), ...(ids as unknown[])];
      had.keys.push(key);
    }
  }
  return [...out.values()];
}
/** 還有幾件。一種只給前面幾件，所以不能用清單的長度算。 */
export const leftOf = (d: TodayPage): number => d.n + d.alerts.length;
/** 「中心：向陽中心」拆成兩欄；沒有冒號的整行一起。 */
export function splitLine(line: string): { k: string; v: string } {
  const at = line.indexOf("：");
  return at > 0 && at <= 8 ? { k: line.slice(0, at), v: line.slice(at + 1).trim() } : { k: "", v: line };
}
/** 按下去以後，先把那一件從畫面拿掉。管理中心的「今天」和 AI助理(報名與審核) 的「要你處理的事」都用；後面那一份沒有主動提醒（alerts）。 */
export function without<T extends Pick<TodayPage, "n" | "groups"> & { alerts?: TodayPage["alerts"] }>(d: T, key: string): T {
  const groups = d.groups.map((g) => (g.items.some((t) => t.id === key) ? { ...g, n: Math.max(0, g.n - 1), items: g.items.filter((t) => t.id !== key) } : g)).filter((g) => g.n);
  return { ...d, ...(d.alerts ? { alerts: d.alerts.filter((w) => `watch:${w.kind}` !== key) } : null), groups, n: groups.reduce((a, g) => a + g.n, 0) };
}
/** 手指放開時算哪一邊：滑得夠遠，或是甩得夠快。 */
export function sideOf(dx: number, vx: number, width: number): "right" | "left" | null {
  const far = Math.min(140, width * 0.32);
  if (dx > far || (dx > 40 && vx > 0.6)) return "right";
  return dx < -far || (dx < -40 && vx < -0.6) ? "left" : null;
}
