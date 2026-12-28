/** 三件小事：一張任務清單，由上往下排優先順序；系統替每位會員挑今天適合他的幾件，有沒有做完由系統判斷。 */
import { type MemberKind, KINDS, ROLE_CODES, type RoleCode } from "../member.ts";
import { dayDiff } from "../time.ts";

type Do = { label: string; /** 做多少的單位；沒有＝做一次就好。 */ unit?: string; n?: number; /** 要指定什麼。 */ target?: "lesson" | "course" | "series" | "link" | "event"; hint: string; icon: string };
export const TASK_DOS = {
  continue: { label: "今天看課幾分鐘", unit: "分鐘", n: 5, hint: "今天看課滿幾分鐘就算做到", icon: "ph-play-circle-fill" },
  lesson: { label: "看完指定的教材", target: "lesson", hint: "看完那一支就算做到", icon: "ph-graduation-cap-fill" },
  course: { label: "看完指定的課程", unit: "堂", n: 1, target: "course", hint: "今天看完裡面幾堂；全部看完過的人不會再看到", icon: "ph-books-fill" },
  series: { label: "看指定的系列", unit: "堂", n: 1, target: "series", hint: "今天看完這個系列裡的幾堂", icon: "ph-stack-fill" },
  reels: { label: "看短影音", unit: "支", n: 3, hint: "每支看超過 3 秒才算", icon: "ph-film-strip-fill" },
  schedule: { label: "看中心課表", hint: "打開自己中心的課表就算", icon: "ph-calendar-dots-fill" },
  homework: { label: "交作業", hint: "從這裡打開繳作業系統就算", icon: "ph-clipboard-text-fill" },
  enroll: { label: "報名活動", unit: "場", n: 1, target: "event", hint: "不指定活動＝報名任何一場都算", icon: "ph-ticket-fill" },
  comment: { label: "留言", unit: "則", n: 1, hint: "在任何一堂課留言", icon: "ph-chat-circle-text-fill" },
  share: { label: "分享給朋友", unit: "次", n: 1, hint: "按分享把課程、影片、清單傳出去", icon: "ph-share-network-fill" },
  link: { label: "打開指定網址", target: "link", hint: "從這裡打開就算", icon: "ph-link-bold" },
} as const satisfies Record<string, Do>;
export type TaskDo = keyof typeof TASK_DOS;
export const taskDo = (k: string): Do | null => (TASK_DOS as Record<string, Do>)[k] ?? null;

/** 給誰看：每一項空的＝不限。獎銜填代碼（最低、最高）。 */
export type TaskWho = { kinds: MemberKind[]; min: string; max: string; units: string[]; roles: RoleCode[] };
/** 什麼時候出現：每天、星期幾（0＝星期日）、日期區間、活動前幾天。 */
export type TaskWhen = { on: "day" | "week" | "range" | "event"; days: number[]; from: string; to: string; before: number };
export type Task = { id: string; on: boolean; do: TaskDo; target: string; n: number; /** 空的＝用預設的句子。 */ text: string; who: TaskWho; when: TaskWhen; /** 固定出現；不是的輪流出現。 */ pin: boolean };
export type TaskSetting = { on: boolean; /** 一天幾件。 */ n: number; /** 一天學習的目標幾分鐘（首頁小樹的進度條）。 */ goal: number; list: Task[] };

export const ANYONE: TaskWho = { kinds: [], min: "", max: "", units: [], roles: [] };
export const EVERY_DAY: TaskWhen = { on: "day", days: [], from: "", to: "", before: 3 };
const task = (id: string, x: Partial<Task> & Pick<Task, "do">): Task => ({ id, on: true, target: "", n: taskDo(x.do)?.n ?? 1, text: "", who: ANYONE, when: EVERY_DAY, pin: false, ...x });
/** 內建的一組：不用設定就能用。 */
export const TASKS: TaskSetting = {
  on: true, n: 3, goal: 30,
  list: [
    task("t-go", { do: "continue", pin: true }),
    task("t-event", { do: "enroll", who: { ...ANYONE, kinds: ["partner", "consumer"] }, when: { ...EVERY_DAY, on: "event", before: 7 } }),
    task("t-reels", { do: "reels" }),
    task("t-schedule", { do: "schedule", who: { ...ANYONE, kinds: ["partner", "consumer"] } }),
    task("t-share", { do: "share", who: { ...ANYONE, kinds: ["partner"] } }),
    task("t-comment", { do: "comment", who: { ...ANYONE, kinds: ["partner", "consumer"] } }),
    task("t-homework", { do: "homework", who: { ...ANYONE, kinds: ["partner"] }, when: { ...EVERY_DAY, on: "week", days: [0, 3] } }),
  ],
};

const int = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
const text = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const pick = <T extends string>(v: unknown, all: readonly T[]): T[] => (Array.isArray(v) ? all.filter((x) => v.includes(x)) : []);
const day = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) ? v : "");
export function cleanTasks(v: unknown): TaskSetting {
  const s = (v && typeof v === "object" ? v : TASKS) as Partial<TaskSetting>;
  const ids = new Set<string>();
  const list = (Array.isArray(s.list) ? s.list : TASKS.list).slice(0, 50).flatMap((x: Partial<Task>): Task[] => {
    if (!x || !x.do || !(x.do in TASK_DOS) || typeof x.id !== "string" || !/^[\w-]{1,24}$/.test(x.id) || ids.has(x.id)) return [];
    ids.add(x.id);
    const link = x.do === "link";
    const target = typeof x.target === "string" ? x.target.trim().slice(0, 300) : "";
    return [{
      id: x.id, on: x.on !== false, do: x.do, target: link && !/^(https:\/\/|\/(?!\/))/.test(target) ? "" : target, n: int(x.n, 1, 99, taskDo(x.do)?.n ?? 1), text: text(x.text, 40), pin: x.pin === true,
      who: { kinds: pick(x.who?.kinds, KINDS), min: text(x.who?.min, 20), max: text(x.who?.max, 20), units: (Array.isArray(x.who?.units) ? x.who.units : []).filter((u): u is string => typeof u === "string").slice(0, 60), roles: pick(x.who?.roles, ROLE_CODES) },
      when: { on: (["day", "week", "range", "event"] as const).find((k) => k === x.when?.on) ?? "day", days: [...new Set((Array.isArray(x.when?.days) ? x.when.days : []).filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort(), from: day(x.when?.from), to: day(x.when?.to), before: int(x.when?.before, 0, 60, 3) },
    }];
  });
  return { on: s.on !== false, n: int(s.n, 1, 6, TASKS.n), goal: int(s.goal, 5, 240, TASKS.goal), list };
}

/** 這位會員合不合「給誰看」。levels＝獎銜代碼 → 高度。 */
export type TaskPerson = { kind: MemberKind; rankLevel: number; unit: string | null; roles: readonly RoleCode[] };
export function taskFor(w: TaskWho, p: TaskPerson, levels: ReadonlyMap<string, number>): boolean {
  if (w.kinds.length && !w.kinds.includes(p.kind)) return false;
  if (w.min && p.rankLevel < (levels.get(w.min) ?? 0)) return false;
  if (w.max && p.rankLevel > (levels.get(w.max) ?? Infinity)) return false;
  if (w.units.length && !(p.unit && w.units.includes(p.unit))) return false;
  return !w.roles.length || w.roles.some((r) => p.roles.includes(r));
}
/** 今天該不該出現；events＝活動的日期（「活動前幾天」用）。 */
export function taskDue(w: TaskWhen, today: string, events: readonly string[] = []): boolean {
  if (w.on === "week") return !w.days.length || w.days.includes(new Date(`${today}T00:00:00Z`).getUTCDay());
  if (w.on === "range") return (!w.from || today >= w.from) && (!w.to || today <= w.to);
  if (w.on === "event") return events.some((d) => dayDiff(today, d) >= 0 && dayDiff(today, d) <= w.before);
  return true;
}
/** 從合適的裡面挑 n 件：固定的先放（照清單順序），剩下的位置每天往後輪；最後照清單的順序排好。 */
export function pickTasks(fit: readonly Task[], n: number, today: string): Task[] {
  const pinned = fit.filter((t) => t.pin).slice(0, n);
  const rest = fit.filter((t) => !t.pin);
  const free = Math.min(n - pinned.length, rest.length);
  const from = free > 0 ? (dayDiff("2026-01-01", today) * free) % rest.length : 0;
  const turn = Array.from({ length: Math.max(0, free) }, (_, i) => rest[(from + i) % rest.length]!);
  return [...pinned, ...turn].sort((a, b) => fit.indexOf(a) - fit.indexOf(b));
}
/** 沒有自己寫文字時的句子；name＝指定的東西叫什麼。 */
export function taskLine(t: Pick<Task, "do" | "n" | "text">, name = ""): string {
  if (t.text) return t.text;
  const it = name ? `「${name}」` : "";
  switch (t.do) {
    case "continue": return `看課 ${t.n} 分鐘`;
    case "lesson": return `看完${it || "指定的教材"}`;
    case "course": return t.n > 1 ? `看${it} ${t.n} 堂` : `看${it || "指定的課程"}`;
    case "series": return `看${it || "指定的系列"} ${t.n} 堂`;
    case "reels": return `看 ${t.n} 支短影音`;
    case "schedule": return "看看這個月的課表";
    case "homework": return "交一份作業";
    case "enroll": return name ? `報名${it}` : t.n > 1 ? `報名 ${t.n} 場活動` : "報名一場活動";
    case "comment": return t.n > 1 ? `留言 ${t.n} 則` : "看完課留一句話";
    case "share": return t.n > 1 ? `分享 ${t.n} 次給朋友` : "分享一堂課給朋友";
    case "link": return `打開${it || "指定的網頁"}`;
  }
}
/** 後台預覽：這一種會員接下來七天會看到哪幾件。 */
export type TaskPreview = { days: { day: string; items: { id: string; line: string }[] }[] };
/** GET /admin/tasks/options：選「給誰看」用的獎銜（由低到高）、中心；names＝清單裡指定的課、教材、系列叫什麼。 */
export type TaskOptions = { ranks: { code: string; name: string; level: number }[]; units: { id: string; name: string }[]; names: Record<string, string> };
