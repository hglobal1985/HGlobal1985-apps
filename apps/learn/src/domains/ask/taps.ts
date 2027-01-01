/**
 * 扭蛋連點送問 AI 的次數（杜杜龍 2027-01-01：連點 20 下送 1 次，40 下送 2 次，依此類推；幾下送、送幾次、每天上限都在後台改）。
 * 數是畫面在數，能不能送由這裡決定：一輪連點先來報到，之後每滿一次來領；同一次不能領兩回，快到不是手點的、隔太久的不算。
 */
import type { TapGift } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import { countDay, giveGift, leftOf } from "../ai/uses.ts";

type Row = { run: string; step: number; at_ms: number; day: string; got: number };
/** 手指再快，一下也要這麼久（毫秒）；網路有快有慢，所以抓得很鬆。 */
const FAST = 30;
/** 算時間時多讓幾秒：手機網路慢。 */
const SLACK = 8000;
const read = (c: Ctx): Promise<Row | null> => row<Row>(c.db, "SELECT run, step, at_ms, day, got FROM ask_taps WHERE member_id = ?", c.me.id);

/** 今天還可以靠連點拿幾次；0＝不送（關著、今天拿滿了、還不能問 AI）。 */
export async function tapsLeft(c: Ctx): Promise<number> {
  const rules = await c.settings("ask");
  if (!rules.tapGift || !rules.tapDay || !c.viewer) return 0;
  const [was, day] = await Promise.all([row<Row>(c.db, "SELECT run, step, at_ms, day, got FROM ask_taps WHERE member_id = ?", c.viewer.id), countDay(c)]);
  return Math.max(0, rules.tapDay - (was?.day === day ? was.got : 0));
}
/** POST /ask/taps：{ start: true }＝開始一輪，回這一輪的編號；{ run, step }＝連點滿第 step 次了，來領。 */
export async function tapGift(c: Ctx): Promise<TapGift> {
  const b = await c.body<{ start?: unknown; run?: unknown; step?: unknown }>();
  const rules = await c.settings("ask");
  if (!rules.on || !rules.tapGift) return fail(409, "off", "現在沒有連點送次數");
  const day = await countDay(c);
  if (b.start === true) {
    const id = newId("tap-");
    await run(c.db, "INSERT INTO ask_taps (member_id, run, step, at_ms, day, got) VALUES (?1, ?2, 0, ?3, ?4, 0) ON CONFLICT(member_id) DO UPDATE SET run = ?2, step = 0, at_ms = ?3", c.me.id, id, c.ms, day);
    return { run: id, got: 0, rest: await tapsLeft(c) };
  }
  const step = Number(b.step);
  const was = await read(c);
  if (!was || was.run !== b.run || !Number.isInteger(step) || step !== was.step + 1) return fail(409, "again", "這一次已經算過了");
  const took = c.ms - was.at_ms;
  const today = was.day === day ? was.got : 0;
  const give = Math.min(rules.tapGive, rules.tapDay - today);
  const fair = took >= rules.tapPer * FAST && took <= rules.tapPer * rules.tapGap * 1000 + SLACK;
  const [left] = await leftOf(c, { card: c.viewer }, ["askPerson"]);
  const may = left!.max !== 0;
  const n = fair && may ? Math.max(0, give) : 0;
  const ok = await run(c.db, "UPDATE ask_taps SET step = ?1, at_ms = ?2, day = ?3, got = ?4 WHERE member_id = ?5 AND run = ?6 AND step = ?7", step, c.ms, day, today + n, c.me.id, was.run, was.step);
  if (!ok) return fail(409, "again", "這一次已經算過了");
  if (n) await giveGift(c, c.me.id, n);
  return { run: was.run, got: n, rest: Math.max(0, rules.tapDay - today - n) };
}
