/**
 * LINE 送來的事。驗過簽章馬上回 200，其餘在背景做：等太久 LINE 會當成沒送到。
 * 停機時大門先把整個請求收著，開放後原封不動再送：同一件事不管送幾次只做一次，也不會因為太舊就丟掉。
 * 每一則都要回，不可以已讀不回；一次傳很多張，等這一批都存好只回一次。
 */
import { RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import { eachLimit } from "../../../../../packages/server-shared/src/notice-push.ts";
import { iso, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, hmac, sameText } from "../../kernel/http.ts";
import { logError } from "../../kernel/log.ts";
import { ranksOf } from "../../kernel/org.ts";
import { lineInText, logLine } from "../chat/line-log.ts";
import { holdCode } from "../locker/codes.ts";
import { BUSY_TAP, press } from "./actions.ts";
import { type LineMessage, type To, reply, say } from "./api.ts";
import { bindUrl, codeFor } from "./bind.ts";
import { savedCard } from "./cards.ts";
import { editorStart, editorTakes } from "./editor.ts";
import { tagOf } from "./errors.ts";
import { BIG, HOLD_DAYS, holdOne } from "./hold.ts";
import { type Item, filesIn, putIn, store } from "./inbox.ts";
import { type Me, fileUrls, meOf, textFor, undoDays } from "./me.ts";
import { showBoundMenu } from "./menu.ts";
import { offersFor, within } from "./poster.ts";
import { undoStmt } from "./publish.ts";
import { type LineEvent, type Plan, type Thing, planOf } from "./say.ts";
import { statsText } from "./stats.ts";
import { batchText, doneLine, filesLabel } from "./summary.ts";
import { politeReply, praiseLine } from "./words.ts";

/** 回完 200 以後，背景大約只有 30 秒：存檔最多等 12 秒、最晚 18 秒回覆，讀圖最晚到 24 秒。quiet＝這麼久沒有新的一則，才當作傳完了。 */
export const pace = { save: 12_000, answer: 18_000, read: 24_000, quiet: 2500 };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export async function webhook(c: Ctx): Promise<{ ok: true }> {
  const secret = c.env.LINE_CHANNEL_SECRET ?? fail(503, "not_configured", "尚未設定 LINE 金鑰");
  const raw = await c.req.text();
  if (!sameText(await hmac(secret, raw, "base64"), c.req.headers.get("x-line-signature") ?? "")) return fail(401, "bad_signature", "簽章不正確");
  const by = new Map<string, LineEvent[]>();
  // 只收一對一的：群組裡的訊息不收。
  for (const e of eventsIn(raw)) if (e?.source?.type === "user" && e.source.userId) by.set(e.source.userId, [...(by.get(e.source.userId) ?? []), e]);
  for (const [line, list] of by) c.after(oneLine(c, line, list), "LINE 訊息");
  return { ok: true };
}
function eventsIn(raw: string): LineEvent[] {
  try {
    const x = (JSON.parse(raw) as { events?: unknown }).events;
    return Array.isArray(x) ? (x as LineEvent[]).slice(0, 100) : [];
  } catch {
    return fail(400, "bad_json", "內容格式不對");
  }
}

type One = { ev: LineEvent; plan: Plan };
type Talk = { origin: string; line: string; me: Me | null };
/** 同一個 LINE 送來的，照順序處理。 */
async function oneLine(c: Ctx, line: string, events: LineEvent[]): Promise<void> {
  const list = await firstTime(c, line, events.map((ev) => ({ ev, plan: planOf(ev, c.ms) })).filter((x) => x.plan.do !== "none"));
  if (!list.length) return;
  const said = list.flatMap(({ ev }) => (ev.type === "message" && ev.message ? [lineInText(ev.message)] : []));
  c.after(logLine(c, line, "in", said), "LINE 紀錄");
  const talk: Talk = { origin: c.url.origin, line, me: await meOf(c, c.url.origin, line) };
  const things = list.flatMap(({ ev, plan }) => (plan.do === "save" ? [{ thing: plan.thing, token: ev.replyToken }] : []));
  await Promise.all([
    (async () => {
      for (const x of list) if (x.plan.do !== "save") await sure(c, { line, token: x.ev.replyToken }, x.ev.message?.id, () => answer(c, talk, x));
    })(),
    things.length && sure(c, { line, token: things.at(-1)!.token }, things.at(-1)!.thing.id, () => (talk.me ? keep(c, { ...talk, me: talk.me }, things) : hold(c, talk, things))),
  ]);
}
/** 沒料到的錯誤也要回一句，附上代碼。 */
async function sure(b: Base, to: To, message: string | undefined, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (e) {
    if (e instanceof RosterDown) return reply(b, to, [say(BUSY_TAP)]);
    await logError(b, "LINE 訊息", e, { message });
    await reply(b, to, [say(await textFor(b, "error", { 代碼: tagOf("E99", message) }).catch(() => "⚠️ 處理時發生錯誤，請稍後再傳一次。"))]);
  }
}

/** 第一次收到的才留下；要存的同時放進收件匣，兩個一起成功或一起不做。傳訊息來＝還是好友。 */
async function firstTime(b: Base, line: string, list: One[]): Promise<One[]> {
  if (!list.length) return [];
  const friend = list.at(-1)!.plan.do !== "leave";
  const got = await write(b.db, [
    ...list.flatMap(({ ev, plan }) => [
      st(b.db, "INSERT OR IGNORE INTO line_events (id, at) VALUES (?, ?)", ev.webhookEventId || (ev.message?.id ? `m${ev.message.id}` : crypto.randomUUID()), b.now),
      plan.do === "save" ? putIn(b, line, plan.thing) : st(b.db, "SELECT 1"),
    ]),
    st(b.db, "INSERT INTO line_friends (line_id, friend, at) VALUES (?1, ?2, ?3) ON CONFLICT(line_id) DO UPDATE SET friend = ?2, at = ?3 WHERE friend <> ?2", line, friend ? 1 : 0, b.now),
  ]);
  return list.filter((x, i) => got[i * 2]! > 0 && (x.plan.do !== "save" || got[i * 2 + 1]! > 0));
}

/** 不用存東西的：按鈕、加好友、打字問事情、貼圖。 */
async function answer(b: Base, { origin, line, me }: Talk, { ev, plan }: One): Promise<void> {
  const send = (list: LineMessage[]) => reply(b, { line, token: ev.replyToken }, list);
  const link = async () => ({ 綁定連結: bindUrl(origin, await codeFor(b, line, true)) });
  if (plan.do === "leave" || plan.do === "none" || plan.do === "save") return;
  if (plan.do === "press") return send(await press(b, origin, line, plan.data));
  if (plan.do === "unknown") return send([say(await textFor(b, "unsupported", { 類型: plan.what, 代碼: tagOf("E06", ev.message?.id) }))]);
  if (plan.do === "help") {
    const help = await textFor(b, "help", { 儲存櫃連結: me?.space ?? `${origin}/me/space?openExternalBrowser=1`, 收回天數: await undoDays(b) });
    return send([say(me ? help : `${help}\n\n${await textFor(b, "unbound", await link())}`)]);
  }
  // 還沒綁定：先綁定才用得到，不管打什麼都只回綁定連結。
  if (!me) return send([say(await textFor(b, plan.do === "join" ? "welcome" : "unbound", await link()))]);
  switch (plan.do) {
    case "join": return send([say(await textFor(b, "welcomeBack"))]);
    case "editor": return send(await editorStart(b, me));
    case "chat": return send([say(await textFor(b, "botOnly"))]);
    case "empty": return send([say(politeReply(me.hello, await textFor(b, "emptyText", { 儲存櫃連結: me.space })))]);
    case "bind":
      // 綁好了還按得到「綁定」：他看到的是舊的選單，順手換成「容量統計」那一張。
      await send([say(await textFor(b, "bindAlready"))]);
      return showBoundMenu(b, line);
    case "quota":
      await send([say(await statsText(b, me))]);
      return me.menu ? undefined : showBoundMenu(b, line);
  }
}

type Things = { thing: Thing; token?: string }[];
/** 還沒綁定：先幫他留 7 天，請他綁定；一次傳很多張只回一次。 */
async function hold(b: Base, { origin, line }: Talk, things: Things): Promise<void> {
  const code = await codeFor(b, line);
  if (await run(b.db, "UPDATE line_codes SET replied_at = ? WHERE code = ? AND replied_at < ?", b.now, code, iso(b.ms - 10_000))) {
    const [, m, d] = twDay(b.ms + HOLD_DAYS * 86_400_000).split("-").map(Number);
    await reply(b, { line, token: things.at(-1)!.token }, [say(`${await textFor(b, "unbound", { 綁定連結: bindUrl(origin, code) })}\n\n${await textFor(b, "held", { 保留天數: HOLD_DAYS, 保留到: `${m}月${d}日` })}`)]);
  }
  await eachLimit(things.filter((x) => x.thing.kind !== "text"), 2, (x) => holdOne(b, x.thing.id, true));
}

/** 已經綁定：存好、等這一批傳完，由最後一則回報全部的結果。 */
async function keep(b: Base, talk: Talk & { me: Me }, things: Things): Promise<void> {
  const from = Date.now();
  const last = things.at(-1)!;
  // 一次最多三則：照片在記憶體裡壓，一起做太多會超過這支程式的記憶體。
  const work = eachLimit(things, 3, async (x) => void (await store(b, x.thing.id, true)));
  await within(work.then(() => true), pace.save);
  await sleep(pace.quiet);
  // 後面還有新的一則：交給它回。
  const later = await row(b.db, "SELECT 1 AS x FROM line_inbox WHERE line_id = ?1 AND replied = 0 AND (created_at, message_id) > (SELECT created_at, message_id FROM line_inbox WHERE message_id = ?2) LIMIT 1", talk.line, last.thing.id);
  if (!later) await report(b, talk, last.token, from);
  await work;
}
async function report(b: Base, { origin, line, me }: Talk & { me: Me }, token: string | undefined, from: number): Promise<void> {
  // 十分鐘以前沒回到的不算這一批，不再回。
  const since = iso(b.ms - 600_000);
  await run(b.db, "UPDATE line_inbox SET replied = 1 WHERE line_id = ? AND replied = 0 AND created_at < ?", line, since);
  // 正在存的、還沒輪到的小檔等一下；大的在背景存，不用等。
  const busy = () => row(b.db, `SELECT 1 AS x FROM line_inbox WHERE line_id = ? AND created_at >= ? AND replied = 0 AND (state = 'doing' OR (state = 'wait' AND tries = 0 AND bytes <= ${BIG})) LIMIT 1`, line, since);
  while (Date.now() - from < pace.answer && (await busy())) await sleep(Math.max(pace.quiet / 2, 20));
  // 一次搶下：兩邊同時想回報，同一則只會被回報一次。
  const list = (await rows<Item>(b.db, "UPDATE line_inbox SET replied = 1 WHERE replied = 0 AND message_id IN (SELECT message_id FROM line_inbox WHERE line_id = ? AND created_at >= ? AND replied = 0 ORDER BY created_at, message_id LIMIT 60) RETURNING *", line, since))
    .sort((x, y) => (x.created_at === y.created_at ? (x.message_id < y.message_id ? -1 : 1) : x.created_at < y.created_at ? -1 : 1));
  if (!list.length) return;
  const files = await rows<{ id: string; kind: string; level: string }>(b.db, "SELECT f.id, f.kind, f.level FROM json_each(?) j JOIN locker_files f ON f.id = j.value WHERE f.deleted_at IS NULL ORDER BY j.key", JSON.stringify(list.flatMap((x) => (x.state === "done" ? filesIn(x) : []))));
  const send = (m: LineMessage[]) => reply(b, { line, token }, m);
  if (!files.length) return send([say(politeReply(me.hello, batchText(list, me.space, list.length === 1 ? await urlOf(b, origin, me, list[0]!) : "")))]);

  const others = batchText(list, "", "", true).split("\n").filter(Boolean);
  const taken = await editorTakes(b, { origin, line, me, files, more: others });
  if (taken) return send(taken);
  const ids = files.map((f) => f.id);
  const kinds = files.map((f) => f.kind);
  const undo = undoStmt(b, { line, member: me.id, kind: "save", label: filesLabel(kinds), data: { files: ids } });
  await undo.stmt.run();
  const [found, days, titles, own] = await Promise.all([
    kinds.includes("image") ? offersFor(b, { line, member: me.id, files: ids, until: from + pace.read }).catch(() => null) : null,
    undoDays(b), b.settings("locker").then((s) => s.titles), files.length === 1 ? fileUrls(b, origin, me, ids) : [],
  ]);
  // 寰宇創辦人的一律「寰宇白金以上」，只說不問。看存成什麼，不看這一刻查不查得到他是誰。
  const level = files[0]!.level as "public";
  const fixed = files.every((f) => f.level === "platinum");
  const badge = fixed ? ((await ranksOf(b).catch(() => [])).find((s) => s.code === "Platinum")?.badge?.url ?? null) : null;
  return send([
    say(own[0] ? `按此開啟檔案 👉 ${own[0]}` : `按此開啟我的雲端檔案 👉 ${me.space}`),
    savedCard({
      undo: undo.id, kinds, days, titles, greet: praiseLine(me.hello), lines: [doneLine(list), ...others], offers: found?.offers ?? [], center: found?.desk.name ?? "",
      who: fixed ? { fixed: "platinum", badge: badge && /^https:/.test(badge) ? badge : null } : level === "public" ? {} : { now: level },
    }),
  ]);
}
/** 只有一則時附上它自己的網址：以前存過的那一個；還在存的先給網址，存好打開就是它。 */
async function urlOf(b: Base, origin: string, me: Me, x: Item): Promise<string> {
  if (x.state === "same") return (await fileUrls(b, origin, me, filesIn(x)))[0] ?? "";
  if ((x.state !== "wait" && x.state !== "doing") || x.kind === "text") return "";
  return me.card?.code ? `${origin}/${me.card.code}/${await holdCode(b, me.id, x.message_id)}` : `${origin}/f/L${x.message_id}`;
}
