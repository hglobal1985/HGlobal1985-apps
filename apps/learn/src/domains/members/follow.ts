/**
 * 跟上會員中心（每分鐘一次；後台按了合併、刪除會馬上再做一次）：
 * 1. 名冊的事件，照號碼一件一件做：帳號合併、拆回、刪除（先藏起來，永久清除才真的刪）、刪了又回來、中心合併；登出要標在登入抄本上，登出和停用要把他開著的聊天斷線。改名、換職務不用做——那些每次都是直接問名冊。
 * 2. 會員中心發的通知，放進行動大學的通知（news.ts）。
 * 做到第幾號記在 follow 那一列。做到一半壞掉，下一次從沒做完的那一件再來，每一步重做都不會壞。
 */
import { endCopies } from "../../../../../packages/member-kit/src/session.ts";
import type { RosterEvent } from "../../../../../packages/member-kit/src/types.ts";
import type { Base } from "../../kernel/base.ts";
import { row, run } from "../../kernel/db.ts";
import { allDomains } from "../../kernel/domain.ts";
import { allTables, mergeKey, splitMember } from "../../kernel/tables.ts";
import { bump } from "../../kernel/versions.ts";
import { iso } from "../../shared.ts";
import { kick } from "../chat/reach.ts";
import { eraseMember, hideMember, joinMember, returnMember } from "./apply.ts";
import { followNews } from "./news.ts";
import { followUnits } from "./units.ts";

const PAGE = 200;
/** 搬一個人要好幾秒；五分鐘還沒做完就當作中斷，換下一次的人接手。 */
const HOLD = 5 * 60_000;
type At = { events: number; notices: number };

export async function follow(b: Base): Promise<{ done: number; told: number }> {
  const at = (await row<At>(b.db, "SELECT events, notices FROM follow WHERE id = 1")) ?? { events: 0, notices: 0 };
  // 平常每分鐘都沒有新的事：看一眼就好，不用搶鎖
  const [events, news] = await Promise.all([b.roster.events(at.events, 1), b.id.call<{ list: unknown[] }>("notices/list", { after: at.notices, limit: 1 })]);
  if (!events.length && !news.list.length) return { done: 0, told: 0 };
  const mine = await row<At>(
    b.db, "INSERT INTO follow (id, locked_until) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET locked_until = ?1 WHERE locked_until < ?2 RETURNING events, notices", iso(Date.now() + HOLD), iso(Date.now()),
  );
  if (!mine) return { done: 0, told: 0 };
  try {
    // 先搬資料再發通知；前面壞掉，通知照樣要送到
    const done = await followEvents(b, mine.events).catch((e: unknown) => ({ e }));
    const told = await followNews(b, mine.notices);
    if (typeof done !== "number") throw done.e;
    return { done, told };
  } finally {
    await run(b.db, "UPDATE follow SET locked_until = '' WHERE id = 1");
  }
}

async function followEvents(b: Base, from: number): Promise<number> {
  const upTo = (seq: number) => run(b.db, "UPDATE follow SET events = ?, at = ? WHERE id = 1", seq, iso(Date.now()));
  let n = 0;
  for (let after = from; ; ) {
    const list = await b.roster.events(after, PAGE);
    for (const e of list) {
      if (!(await one(b, e))) continue;
      n++;
      await upTo(e.seq);
    }
    // 中心：一次對完，不用一件一件來
    if (list.some((e) => e.kind === "unit" && e.other !== "ranks")) n += await followUnits(b);
    if (!list.length) return n;
    after = list.at(-1)!.seq;
    await upTo(after);
    if (list.length < PAGE) return n;
  }
}

/** 一件：要跟著做的才做；回有沒有做。 */
async function one(b: Base, { kind, member: who, other, at }: RosterEvent): Promise<boolean> {
  if (!who) return false;
  if (kind === "signout") await endCopies(b.db, { member: who, other, at });
  // 網頁每次都會重新確認是誰，聊天那一條線是一直開著的：不斷掉的話，被登出的手機還收得到訊息
  if (kind === "off" && other === "leave") {
    await kick(b, who);
    await hideMember(b, who, at);
  } else if (kind === "on" && (other === "back" || other === "bare")) await returnMember(b, who, other === "bare");
  else if (kind === "signout" || kind === "off") return await kick(b, who, other ?? undefined), true;
  else if (kind === "merged" && other) await joinMember(b, who, other);
  else if (kind === "split" && other) {
    await splitMember(b.env, allTables(), mergeKey(who, other), other);
    for (const d of allDomains()) await d.split?.(b, who, other);
  } else if (kind === "deleted") await eraseMember(b, who);
  else return false;
  await bump(b.db, "catalog", "people", "centers", "reels").run();
  return true;
}
