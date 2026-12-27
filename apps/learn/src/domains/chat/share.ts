/**
 * 分享（轉傳）：聊天裡選好的幾則、別的頁面的文字或檔案，一次傳給好幾位。
 * 人少當場送完；人多先記下來在背景慢慢送，中途斷掉會接著送，同一位不會收到兩次。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row, run } from "../../kernel/db.ts";
import { HttpError, fail, newId, sha256 } from "../../kernel/http.ts";
import { type Job, enqueue } from "../../kernel/jobs.ts";
import { CHAT_SHARE_MAX, HQ_ID, unitOfRole } from "../../shared.ts";
import { keepInFolder } from "./files.ts";
import { HELD, held } from "./center.ts";
import { mayTalk, peerOf } from "./people.ts";
import { type Voice, post } from "./post.ts";
import { room } from "./reach.ts";
import type { NewMsg, RoomMsg } from "./room.ts";
import { rolePeer } from "./roles.ts";
import { draftOf, openConv, sideOf, urlsIn, voiceOf } from "./talk.ts";

/** 人數 × 則數不超過這個，就當場送完（失敗看得到）。 */
const NOW = 40;
type Plan = { id: string; msgs: NewMsg[]; to: string[] };

/** 傳給一位；沒有關係、找不到這個人的就略過。 */
async function one(b: Base, v: Voice, p: Plan, to: string): Promise<boolean> {
  const me = v.role ? { id: v.id, center: null } : v.me;
  try {
    const conv = await openConv(b, me, to);
    await post(b, v, conv, to, p.msgs.map((m, i) => ({ ...m, cid: m.cid ?? `${p.id}-${i}` })), { push: `分享了 ${p.msgs.length} 則訊息給你`, wait: true });
    return true;
  } catch (e) {
    if (e instanceof HttpError && e.status < 500) return false;
    throw e;
  }
}
/** 一次五位。回送到幾位；時間不夠時停下來，還沒送的留在 p.to。 */
async function run5(b: Base, v: Voice, p: Plan, more: (left: string[]) => Promise<boolean>): Promise<number> {
  let n = 0;
  while (p.to.length) {
    const some = p.to.slice(0, 5);
    n += (await Promise.all(some.map((x) => one(b, v, p, x)))).filter(Boolean).length;
    p.to = p.to.slice(5);
    if (!(await more(p.to))) break;
  }
  return n;
}

type Body = { to?: unknown; from?: { id?: unknown; seqs?: unknown }; items?: unknown; note?: unknown; as?: unknown; tag?: unknown };
/**
 * to＝給哪幾位；from＝聊天裡選好的幾則，items＝別的頁面帶來的（文字、自己的檔案、名片）；note＝另外打的一句話，接在最後。
 * tag＝前台替這一次分享取的編號：斷線後再按一次，每一位的聊天室都認得是同一次，不會收到兩份。
 */
export async function share(c: Ctx): Promise<{ sent: number; later: boolean }> {
  const b = await c.body<Body>();
  const v = await voiceOf(c, b.as ?? null);
  if (unitOfRole(v.id) && held(c)) return fail(409, "preview_only", HELD);
  const to = [...new Set((Array.isArray(b.to) ? b.to : []).filter((x): x is string => typeof x === "string" && !!x && x !== v.id))].slice(0, CHAT_SHARE_MAX.people);
  if (!to.length) return fail(400, "no_one", "請先勾選要分享給誰");
  const note = String(b.note ?? "").trim().slice(0, CHAT_SHARE_MAX.note);
  const msgs: NewMsg[] = [];
  if (b.from) {
    const conv = Number(b.from.id);
    await sideOf(c, v.id, conv);
    const seqs = (Array.isArray(b.from.seqs) ? b.from.seqs : []).slice(0, CHAT_SHARE_MAX.items);
    if (!seqs.length) return fail(400, "empty", "請先選要分享的訊息");
    const got = await room<RoomMsg[]>(c, conv, "many", { sub: v.id, seqs });
    if (!got.length) return fail(400, "recalled", "選的訊息已經收回了");
    msgs.push(...got.map((m) => ({ kind: m.kind, body: m.body, ref: m.ref })));
  } else msgs.push(...(await draftOf(c, b.items)).msgs.map(({ cid: _cid, ...m }) => m));
  if (note) msgs.push({ kind: "text", body: note });
  // 文字裡的網址收進自己的「聊天檔案」；別人的檔案不另外存一份。
  const urls = [...new Set(msgs.filter((m) => m.kind === "text").flatMap((m) => urlsIn(m.body)))];
  if (urls.length) c.after(keepInFolder(c, v.me.id, [], urls), "聊天檔案");
  const id = newId("sh");
  if (typeof b.tag === "string" && b.tag) {
    const once = (await sha256(`${v.id}|${b.tag}|${JSON.stringify(msgs)}`)).slice(0, 24);
    msgs.forEach((m, i) => (m.cid = `${once}-${i}`));
  }
  if (to.length * msgs.length <= NOW) return { sent: await run5(c, v, { id, msgs, to }, async () => true), later: false };
  // 人多：沒有關係的先挑掉，才說得出會送給幾位。
  const ok: string[] = [];
  for (const x of to) if (await mayTalk(c, v.role ? { id: v.id, center: null } : v.me, x)) ok.push(x);
  if (!ok.length) return { sent: 0, later: false };
  await run(c.chat, "INSERT INTO chat_shares (id, by_sub, hq, role, msgs_json, to_json, at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, v.me.id, v.id === HQ_ID ? 1 : 0, unitOfRole(v.id) ? v.id : "", JSON.stringify(msgs), JSON.stringify(ok), c.now);
  await enqueue(c, { kind: "chat.share", key: id, payload: { id } });
  return { sent: ok.length, later: true };
}
/** 背景：把還沒送完的送完；每送五位就記一次剩下誰。 */
export async function shareJob(j: Job, { id }: { id: string }): Promise<{ again: number } | void> {
  const x = await row<{ by_sub: string; hq: number; role: string; msgs_json: string; to_json: string }>(j.chat, "SELECT by_sub, hq, role, msgs_json, to_json FROM chat_shares WHERE id = ?", id);
  if (!x) return;
  const me = await j.roster.card(x.by_sub);
  const p: Plan = { id, msgs: parse<NewMsg[]>(x.msgs_json, []), to: parse<string[]>(x.to_json, []) };
  if (me?.state === "ok") {
    const role = x.role || (x.hq ? HQ_ID : "");
    await run5(j, { id: role || me.id, role: !!role, me, peer: (await rolePeer(j, role)) ?? peerOf(me) }, p, async (left) => {
      await run(j.chat, "UPDATE chat_shares SET to_json = ? WHERE id = ?", JSON.stringify(left), id);
      return j.left() > 60_000;
    });
    if (p.to.length) return { again: 1 };
  }
  await run(j.chat, "DELETE FROM chat_shares WHERE id = ?", id);
}
