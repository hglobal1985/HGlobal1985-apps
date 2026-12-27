/** 報名幾個畫面共用的字和顏色。 */
import type { PersonLike, PillTone } from "@kit/ui";
import type { Face, OrderState } from "@shared/walk/order.ts";

export const TONE: Record<OrderState, PillTone> = { pending: "warning", ok: "success", back: "danger", out: "muted" };
/** 名單上的一張臉 → 共用的人名列。 */
export const personOf = (f: Face): PersonLike => ({ id: f.id, name: f.name, noName: f.noName, avatar: f.avatar, rankName: f.rank, center: f.center ? { id: "", name: f.center } : null });
/** 審核、報名改了以後，要重抓的東西。 */
export const TOUCHED = ["/orders", "/todos", "/home", "/courses"] as const;
