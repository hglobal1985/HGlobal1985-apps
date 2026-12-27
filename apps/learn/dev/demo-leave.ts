/** 示範：和林示範聊過、後來刪除帳號的人（封存的對話），和林示範自己隱藏的一個對話。都是假名。 */
import type { NewSession } from "../../../packages/member-kit/src/types.ts";
import type { SeedPerson } from "../../id/dev/seed.ts";
import type { ExecutionContext } from "../src/shared.ts";
import { setRows } from "../src/domains/chat/post.ts";
import { room } from "../src/domains/chat/reach.ts";
import type { Sent } from "../src/domains/chat/room.ts";
import { openConv } from "../src/domains/chat/talk.ts";
import { follow } from "../src/domains/members/follow.ts";
import type { Deps } from "../src/kernel/base.ts";
import { st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { Job } from "../src/kernel/jobs.ts";

export const LEAVERS: SeedPerson[] = [
  { id: "leaver", name: "離開範例", rank: "Gold_Producer", number: "1000021" },
  { id: "quiet", name: "安靜範例", rank: "Percent_9", number: "1000022" },
];
const TALKS: [who: string, lines: [mine: boolean, hours: number, text: string][]][] = [
  ["leaver", [[false, 77, "示範：謝謝你這段時間的照顧"], [true, 76, "不客氣，有需要隨時找我"], [false, 75, "示範：課本我放在中心櫃台"]]],
  ["quiet", [[false, 51, "示範：這個月的團購單我整理好了"], [true, 50, "收到"]]],
];
export async function seedLeave(env: Env, deps: Deps, exec: ExecutionContext, pass: string): Promise<void> {
  const b = new Job(env, exec, deps, "demo", 1, 5);
  for (const [who, lines] of TALKS) {
    const conv = await openConv(b, { id: "partner", center: null }, who, true);
    const names = { partner: "林示範", [who]: LEAVERS.find((x) => x.id === who)!.name };
    let last: Sent | null = null;
    for (const [mine, hours, body] of lines) last = await room<Sent>(b, conv, "send", { sub: mine ? "partner" : who, at: new Date(Date.now() - hours * 3_600_000).toISOString(), msgs: [{ kind: "text", body }], reply: null, names, meta: {} });
    await room(b, conv, "read", { sub: "partner", seq: lines.length });
    await setRows(b, conv, { id: lines.at(-1)![0] ? "partner" : who }, lines.at(-1)![0] ? who : "partner", last!.msgs.at(-1)!, {});
    if (who === "quiet") await write(b.chat, [st(b.chat, "UPDATE chat_members SET hidden_at = ? WHERE sub = 'partner' AND conv_id = ?", b.now, conv)]);
  }
  const { token } = await deps.id.call<NewSession>("session/redeem", { pass, device: "本機", platform: "web" });
  await deps.id.call("people/delete", { id: "leaver", ok: "ok" }, token);
  await follow(b);
}
