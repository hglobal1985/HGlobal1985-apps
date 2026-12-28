/** 報名資料的樣子，和把它變成畫面要的格式。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, inserts, st } from "../../kernel/db.ts";
import { newId } from "../../kernel/http.ts";
import { ROLE_LABEL, type Card, type Face, type MyOrder, type OrderEvent, type OrderState, type OrderVia, centerTitle, isHq } from "../../shared.ts";
import { type CourseGate, courseCard } from "../catalog/index.ts";
import type { Desk } from "./desk.ts";

export type OrderRow = {
  id: string; member_id: string; course_id: string; title: string; state: OrderState; via: OrderVia; need: number;
  unit_id: string | null; unit_name: string; ours: number; name: string; why: string; by_id: string | null; done_at: string | null; told: string; at: string;
};
export type EventRow = { id: string; order_id: string; what: OrderEvent["what"]; by_id: string; by_title: string; text: string; at: string };

const COLS = ["id", "member_id", "course_id", "title", "state", "via", "need", "unit_id", "unit_name", "ours", "name", "why", "by_id", "done_at", "told", "at"] as const;
const EVENT = ["id", "order_id", "what", "by_id", "by_title", "text", "at"] as const;
export const addOrders = (b: Base, list: readonly OrderRow[]): Stmt[] => inserts(b.db, "orders", [...COLS], list.map((o) => COLS.map((k) => o[k])), "OR IGNORE");
export const addEvents = (b: Base, list: readonly EventRow[]): Stmt[] => inserts(b.db, "order_events", [...EVENT], list.map((e) => EVENT.map((k) => e[k])), "OR IGNORE");
export const event = (b: Base, order: string, what: EventRow["what"], by: { id: string; title: string }, text = ""): EventRow => ({ id: newId("oe"), order_id: order, what, by_id: by.id, by_title: by.title, text, at: b.now });

/** 同一筆報名的通知：wait＝給審核的人、done＝給本人的結果。 */
export const WAIT = (id: string): string => `order:${id}`;
export const DONE = (id: string): string => `order:${id}:done`;

/** 審核紀錄上寫的職務：總部、會長、總編輯照職務；其他是這一堂的幫手或指定的人。 */
export function dutyOf(c: Ctx): string {
  const role = c.me.roles.find((r) => r.role === "super_admin") ?? c.me.roles.find((r) => r.role === "secretary") ?? c.me.roles.find((r) => r.role === "president") ?? c.me.roles.find((r) => r.role === "chief") ?? c.me.roles.find((r) => r.role === "reviewer");
  return role ? ROLE_LABEL[role.role] : isHq(c.me) ? "總部" : "審核人員";
}

const EMPTY: Omit<Face, "id" | "name"> = { avatar: null, rank: "", center: "" };
/** 名冊有就用現在的名字和中心；名冊讀不到這個人，用報名當下記的。 */
export function faceOf(cards: ReadonlyMap<string, Card>, id: string, old: { name: string; unit_name: string } | null = null): Face {
  const x = cards.get(id);
  if (!x) return { ...EMPTY, id, name: old?.name || "名冊裡找不到", center: centerTitle(old?.unit_name ?? "") };
  return { id, name: x.name, ...(x.noName ? { noName: true as const } : {}), avatar: x.avatar, rank: x.rankName ?? "", center: centerTitle(x.center?.name ?? old?.unit_name ?? "") };
}
/** 匯出的表格裡，名字不是本名的寫清楚。 */
export const nameCell = (f: Face): string => (f.noName ? `${f.name}（未填本名）` : f.name);
export type Up = { platinum: string; diamond: string };
/** 上手白金、上手鑽石的名字（只給審核和匯出用）。窗口沒回答要寫「暫時讀不到」，不可以寫成沒有。 */
export async function uplines(b: Base, ids: readonly string[]): Promise<(id: string) => Up> {
  const got = ids.length ? await b.roster.lines([...new Set(ids)]).catch(() => null) : new Map();
  return (id) => (got ? { platinum: got.get(id)?.platinum ?? "", diamond: got.get(id)?.diamond ?? "" } : { platinum: "暫時讀不到", diamond: "暫時讀不到" });
}
export const upText = (u: Up): string => [u.platinum && `上手白金 ${u.platinum}`, u.diamond && `上手鑽石 ${u.diamond}`].filter(Boolean).join("・");
/** 誰審：最多三位的名字；空的＝總部。 */
export async function deskNames(b: Base, desk: Desk, o: Pick<OrderRow, "member_id" | "course_id" | "unit_id" | "ours">): Promise<string[]> {
  const ids = desk.faces(o);
  const cards = await b.roster.cards(ids).catch(() => new Map<string, Card>());
  return ids.flatMap((id) => cards.get(id)?.name ?? []);
}
export async function myOrder(c: Ctx, g: CourseGate, o: OrderRow, desk: Desk | null): Promise<MyOrder> {
  const x = (await c.catalog()).courses.get(o.course_id);
  return {
    id: o.id, state: o.state, via: o.via, title: x?.title ?? o.title, card: x ? courseCard(c, g, x, true) : null, at: o.at, doneAt: o.done_at, why: o.why,
    desk: o.state === "pending" && desk ? await deskNames(c, desk, o) : [], cancel: o.state === "pending" || o.state === "ok",
  };
}
/** 他現在能不能上這門課。 */
export const enroll = (b: Base, member: string, course: string, state: "pending" | "ok", order: string, at = b.now): Stmt =>
  st(b.db, "INSERT INTO enrollments (member_id, course_id, state, order_id, at) VALUES (?, ?, ?, ?, ?)", member, course, state, order, at);
