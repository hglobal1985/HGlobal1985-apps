/**
 * 報名狀態變了要告訴誰。晚幾秒才發：按錯馬上復原的，就不會有人收到通知。
 * orders.told 記著「已經通知到哪個狀態」，所以工作重做幾次都只會發一次。
 */
import { rows, write, st } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { notify } from "../../kernel/notify.ts";
import { viaLabel } from "../../shared.ts";
import { check } from "../achieve/uses.ts";
import { DONE, type OrderRow, WAIT, faceOf } from "./data.ts";
import { Desk } from "./desk.ts";

/** 晚幾秒：畫面上的「復原」停五秒，多留一點給網路。 */
export const TELL_AFTER = 8;

export async function tell(j: Job, d: { ids: string[] }): Promise<void> {
  const list = await rows<OrderRow>(j.db, "SELECT * FROM orders WHERE told <> state AND id IN (SELECT value FROM json_each(?))", JSON.stringify(d.ids));
  if (!list.length) return;
  const [desk, cards, cat] = await Promise.all([Desk.open(j), j.roster.cards(list.map((o) => o.member_id)), j.catalog()]);
  for (const o of list) {
    const x = cat.courses.get(o.course_id);
    const title = (x?.title ?? o.title).replace(/\s+/g, " ").trim();
    const who = faceOf(cards, o.member_id, o);
    // 結果一律連到課程頁（沒有報名明細頁）。
    const page = x?.path ?? `/course/${o.course_id}`;
    const from = [who.name, who.center].filter(Boolean).join("・");
    const mine = { to: o.by_id === o.member_id ? [] : [o.member_id], group: DONE(o.id) };
    if (o.state === "pending")
      // 待審核的只響手機，不進通知清單（清單由「AI助理」和「今天」的待辦顯示）。
      await notify(j, { type: "task", to: desk.of(o), group: WAIT(o.id), title: "有新的報名待審核", body: `${from}｜${title}｜${viaLabel(o.via, true)}`, link: "/me/orders?tab=wait" });
    else if (o.state === "ok" && o.via === "invite" && !o.by_id) await notify(j, { type: "enroll", to: desk.of(o), group: WAIT(o.id), title: "有人用邀請碼加入課程", body: `${from}｜${title}`, link: page });
    else if (o.state === "ok") await notify(j, { type: "order", ...mine, title: "報名通過了，可以上課了", body: `「${title}」`, link: page });
    else await notify(j, { type: "order", ...mine, title: o.state === "back" ? "報名被退回了" : "報名資格被移除了", body: `「${title}」${o.why ? `\n原因：${o.why}` : ""}`, link: page });
    await write(j.db, [st(j.db, "UPDATE orders SET told = ? WHERE id = ? AND state = ?", o.state, o.id, o.state)]);
    if (o.state === "ok") await check(j, { member: o.member_id });
  }
}
