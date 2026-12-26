/** 徽章用點選的方式組條件：先選動詞，再選對象、時段。新增動詞只要在 VERBS 加一行。 */
import { BADGE_KINDS, badgeLine, FEATURES, type AdminBadge, type BadgeKind, type Feature } from "@shared/walk/badge.ts";

export type Time = "any" | "early" | "night" | "weekend" | "day";
export const TIMES: Record<Time, string> = { any: "不限時段", early: "早晨（4～8 點）", night: "夜間（22～4 點）", weekend: "週末", day: "同一天內" };
export type Obj = { name: string; kind?: BadgeKind; times?: Record<Time, BadgeKind>; feature?: Feature };
/** icon＝這個動詞預設的圖案，同一個動詞全站一致。 */
export const VERBS: { verb: string; icon: string; objects: Obj[] }[] = [
  { verb: "完成", icon: "✅", objects: [{ name: "教材", times: { any: "lessons", early: "early", night: "night", weekend: "weekend", day: "day_lessons" } }] },
  { verb: "學完", icon: "🎓", objects: [{ name: "課程", kind: "courses" }] },
  { verb: "指定學習", icon: "🎯", objects: [{ name: "教材", kind: "lesson" }, { name: "課程", kind: "course" }, { name: "系列", kind: "series_done" }] },
  { verb: "累計學習", icon: "📚", objects: [{ name: "時間", kind: "minutes" }, { name: "天數", kind: "days" }] },
  { verb: "連續學習", icon: "🔥", objects: [{ name: "天數", kind: "streak" }] },
  { verb: "報名", icon: "📝", objects: [{ name: "課程", kind: "joined" }] },
  { verb: "學過", icon: "🧭", objects: [{ name: "不同分類", kind: "cats" }] },
  { verb: "留言", icon: "💬", objects: [{ name: "課程留言板", kind: "comments" }] },
  { verb: "訂閱", icon: "🔔", objects: [{ name: "中心", kind: "centers" }, { name: "系列", kind: "series" }, { name: "中心和系列", kind: "follows" }] },
  { verb: "使用", icon: "🧰", objects: [{ name: "某個功能", kind: "feature" }] },
  { verb: "分享", icon: "📤", objects: [{ name: "給朋友", kind: "feature", feature: "share" }, { name: "我的最愛", kind: "feature", feature: "list_share" }] },
  { verb: "建立", icon: "📋", objects: [{ name: "清單", kind: "lists" }] },
  { verb: "被看過", icon: "👀", objects: [{ name: "我的最愛", kind: "list_people" }] },
  { verb: "下載", icon: "📥", objects: [{ name: "檔案", kind: "files" }] },
];
/** 「隨機」和「自選」用的圖庫。 */
export const POOL = "🏅 🔥 🌱 📚 🎓 🔔 💬 ⭐ 🌟 🏆 🚀 💎 🎯 🧭 🍀 🎖️ 🌳 🌻 🌈 ☀️ 🌙 🦉 🐦 🐓 ✏️ 📖 🔭 🔑 🎁 🎈 🎉 👑 ❤️ 🤝 🙌 👣 🧩 🪴 🏔️ ⚡".split(" ");
/** 安麗官方影片抽出來的：條件固定，只能改名稱、說明、難易度、要不要開。 */
export const isDrawn = (b: Pick<AdminBadge, "icon">): boolean => b.icon === "@amway";

export type Form = { v: number; o: number; time: Time; goal: number; unit: string; target: string; targetName: string; mode: "default" | "random" | "pick"; icon: string; title: string; /** 名稱自己改過，不再跟著句子換。 */ own: boolean; about: string; level: 1 | 2 | 3; active: boolean };
export const blank = (): Form => renamed({ v: 0, o: 0, time: "any", goal: 5, unit: "", target: "", targetName: "", mode: "default", icon: VERBS[0]!.icon, title: "", own: false, about: "", level: 1, active: true });
export const objOf = (f: Pick<Form, "v" | "o">): Obj => VERBS[f.v]!.objects[f.o]!;
export const kindOf = (f: Pick<Form, "v" | "o" | "time">): BadgeKind => objOf(f).times?.[f.time] ?? objOf(f).kind!;
export const unitOf = (f: Form): string => f.unit || BADGE_KINDS[kindOf(f)].unit;
export const targetSay = (f: Form): string => {
  const o = objOf(f);
  const key = (o.feature ?? f.target) as Feature;
  return o.kind === "feature" ? (FEATURES[key]?.label ?? "") : f.targetName;
};
export const sentence = (f: Form): string => badgeLine({ kind: kindOf(f), goal: f.goal, unit: f.unit }, targetSay(f) || "還沒選");
const renamed = (f: Form): Form => (f.own ? f : { ...f, title: sentence(f).slice(0, 30) });
/** 條件反查回動詞、對象、時段；認不得的回 null。 */
export function recipe(b: Pick<AdminBadge, "kind" | "target">): Pick<Form, "v" | "o" | "time"> | null {
  let loose: Pick<Form, "v" | "o" | "time"> | null = null;
  for (const [v, x] of VERBS.entries())
    for (const [o, obj] of x.objects.entries()) {
      const time = (Object.entries(obj.times ?? {}) as [Time, BadgeKind][]).find(([, k]) => k === b.kind)?.[0];
      if (time) return { v, o, time };
      if (obj.kind !== b.kind || (obj.feature && obj.feature !== b.target)) continue;
      if (b.kind !== "feature" || obj.feature) return { v, o, time: "any" };
      loose = { v, o, time: "any" };
    }
  return loose;
}
export function formOf(b: AdminBadge): Form {
  const r = recipe(b) ?? { v: 0, o: 0, time: "any" as const };
  const unit = b.unit === BADGE_KINDS[b.kind].unit ? "" : b.unit;
  return { ...r, goal: b.goal, unit, target: b.target, targetName: b.targetName, mode: b.icon === VERBS[r.v]!.icon ? "default" : "pick", icon: b.icon, title: b.title, own: true, about: b.about, level: b.level, active: b.active };
}
/** 改一項：換動詞或對象就把指定的東西清掉、數量固定的改成 1；圖案、名稱沒自己改過就跟著換。 */
export function change(f: Form, p: Partial<Form>): Form {
  const n = { ...f, ...p };
  if (p.v !== undefined && p.v !== f.v) n.o = 0;
  if (n.v !== f.v || n.o !== f.o) Object.assign(n, { target: "", targetName: "", unit: "", time: "any" });
  if (n.mode === "default") n.icon = VERBS[n.v]!.icon;
  const k = BADGE_KINDS[kindOf(n)];
  if ("one" in k || (n.v !== f.v && kindOf(n) === "feature")) n.goal = 1;
  return p.title !== undefined ? { ...n, own: !!p.title.trim() } : renamed(n);
}
export const randomIcon = (not: string): string => {
  const pool = POOL.filter((x) => x !== not);
  return pool[Math.floor(Math.random() * pool.length)]!;
};
/** 送給伺服器的樣子。 */
export const bodyOf = (f: Form) => ({ kind: kindOf(f), goal: f.goal, unit: f.unit, target: objOf(f).feature ?? f.target, icon: f.icon, title: f.title.trim(), about: f.about.trim(), level: f.level, active: f.active });
/** 還不能存的原因。 */
export function whyNot(f: Form): string | undefined {
  const what = "target" in BADGE_KINDS[kindOf(f)] && !objOf(f).feature && !f.target;
  return what ? (kindOf(f) === "feature" ? "先選哪一個功能" : `先選要指定的${objOf(f).name}`) : undefined;
}
/** 會員完成度：拿到的人占全部會員多少。 */
export type Reach = "none" | "low" | "mid" | "high";
export const REACH: Record<Reach, string> = { none: "還沒有人", low: "少數", mid: "中等", high: "多數" };
export const reachOf = (got: number, people: number): Reach => (!got ? "none" : !people || got / people < 0.1 ? "low" : got / people < 0.4 ? "mid" : "high");
export const LEVEL: Record<1 | 2 | 3, string> = { 1: "簡單", 2: "普通", 3: "困難" };
