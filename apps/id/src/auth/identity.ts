/** 認人：這個 LINE／Google／Apple 帳號是哪一位會員。只認對方給的固定編號，名字和信箱都只是線索。 */
import type { MyLogin } from "../../../../packages/shared/src/id-api.ts";
import type { Ctx } from "../env.ts";
import { newUuid } from "../lib/crypto.ts";
import { batch, both, event, inChunks, marks, note, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { createWork } from "../members/create.ts";
import { comeBack } from "../members/leave.ts";
import { rememberBack } from "../backup/store.ts";
import { backOf, usedMark } from "./marks.ts";
import { type Identity, type Provider, PROVIDER_NAME } from "./providers.ts";

export const emailNorm = (e: string | null | undefined): string | null => {
  const x = e?.trim().toLowerCase();
  return x && x.includes("@") && x.length <= 254 ? x : null;
};

/** 這個登入帳號是誰的；沒看過是 null。 */
export const ownerOf = async (c: Ctx, i: Pick<Identity, "provider" | "sub">): Promise<string | null> =>
  (await row<{ member_id: string }>(c.vault, "SELECT member_id FROM identities WHERE provider = ? AND subject = ?", i.provider, i.sub))?.member_id ?? null;

/** 停用、刪除的人不能登入。回 null＝可以。 */
export async function whyBlocked(c: Ctx, member: string): Promise<"off" | "gone" | null> {
  const p = await row<{ state: string }>(c.roster, "SELECT state FROM persons WHERE id = ?", member);
  return p?.state === "off" ? "off" : p?.state === "gone" ? "gone" : null;
}

const insert = (c: Ctx, i: Identity, member: string): Stmt =>
  st("INSERT INTO identities (provider, subject, member_id, email, email_ok, email_relay, picture, linked_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", i.provider, i.sub, member, emailNorm(i.email), i.emailOk ? 1 : 0, i.relay ? 1 : 0, i.picture ?? null, c.at, c.at);

/** 每次登入成功：更新這個登入方式的信箱、時間、大頭照。回應後才做，不拖慢登入。 */
export function touch(c: Ctx, member: string, i: Identity): void {
  const email = emailNorm(i.email);
  c.after(
    (async () => {
      const had = await row<{ picture: string | null }>(c.vault, "SELECT picture FROM identities WHERE provider = ? AND subject = ?", i.provider, i.sub);
      const now = email ? st("UPDATE identities SET email = ?, email_ok = ?, email_relay = ?, picture = COALESCE(?, picture), last_at = ? WHERE provider = ? AND subject = ?", email, i.emailOk ? 1 : 0, i.relay ? 1 : 0, i.picture ?? null, c.at, i.provider, i.sub)
        : st("UPDATE identities SET picture = COALESCE(?, picture), last_at = ? WHERE provider = ? AND subject = ?", i.picture ?? null, c.at, i.provider, i.sub);
      // 大頭照是登入方式帶來的，對方那邊換了，這邊就跟著換（排程會存一份回來，見 members/avatar.ts）
      const newer = i.picture && i.picture !== had?.picture ? st("UPDATE persons SET avatar = ?, avatar_key = NULL, ver = ver + 1, updated_at = ? WHERE id = ? AND avatar_from = 'login'", i.picture, c.at, member) : null;
      await Promise.all([batch(c.vault, [now]), newer ? batch(c.roster, [newer]) : null]);
    })(),
  );
}

/**
 * 開一個新帳號，這個登入方式就是他的。同一個人連按兩次時，第二次會認出第一次開的那個帳號。
 * 刪除過帳號的人用同一個登入方式回來（marks.ts）：期限內全部恢復（members/leave.ts）；已經永久清除的當新會員、從頭填，只是沿用原本的編號。
 */
export async function signUp(c: Ctx, i: Identity, country: string, app: string | null): Promise<{ member: string; isNew: boolean }> {
  const back = await backOf(c, i);
  if (back?.how === "here") {
    await link(c, back.member, i, "back");
    await batch(c.vault, [usedMark(c, back.mark)]);
    return { member: (await ownerOf(c, i)) ?? back.member, isNew: false };
  }
  if (back && (await comeBack(c, back.member, app))) {
    // 用的是刪除以後才換的登入方式也要認得；平常這一種已經跟著放回來了
    if ((await ownerOf(c, i)) === null) await link(c, back.member, i, "back");
    return { member: (await ownerOf(c, i)) ?? back.member, isNew: false };
  }
  const member = back?.member ?? newUuid(c.now.getTime());
  const vault = back ? [
    usedMark(c, back.mark), st("UPDATE deletions SET back_at = ? WHERE member_id = ? AND state = 'done' AND back_at IS NULL", c.at, member),
    ...(back.off ? [st("INSERT INTO suspensions (id, member_id, why, at) VALUES (?, ?, '刪除帳號以前就是停用的', ?)", newUuid(c.now.getTime()), member, c.at)] : []),
  ] : [];
  try {
    await both(c, "signup", [insert(c, i, member), ...vault], [
      ...createWork(c, { id: member, name: i.name, avatar: i.picture, country, app }, back ?? undefined),
      ...(back ? [event(c, "on", member, "back")] : []), note(c, back ? "member.back" : "member.new", member, null, app, { how: i.provider }),
    ]);
    if (back && c.env.FILES) c.after(rememberBack(c, [member], false));
    return { member, isNew: true };
  } catch (e) {
    const owner = /UNIQUE constraint failed: identities/i.test((e as Error).message) ? await ownerOf(c, i) : null;
    if (!owner) throw e;
    return { member: owner, isNew: false };
  }
}

/** 「你的帳號多了一種登入方式」：只通知一次，打開就可以拿掉。 */
const linkedNotice = (c: Ctx, member: string, i: Identity): Stmt =>
  st(
    "INSERT INTO notices (member_id, type, payload_json, same, at) VALUES (?, 'login.linked', ?, ?, ?) ON CONFLICT DO NOTHING",
    member, JSON.stringify({ title: `你的帳號加上了${PROVIDER_NAME[i.provider]}登入`, body: "以後兩種都可以登入。不是你加的話，打開就可以拿掉。", link: "/me/settings/account" }), `login:${i.provider}:${i.sub}`, c.at,
  );

/** 把一種登入方式接到這個人的帳號。別人已經在用就不接（兩個帳號要不要合起來，由杜杜龍決定）。 */
export async function link(c: Ctx, member: string, i: Identity, how: "self" | "back" | "email" | "staff", by: string | null = null): Promise<"linked" | "already" | "in_use"> {
  const owner = await ownerOf(c, i);
  if (owner) return owner === member ? "already" : "in_use";
  try {
    await both(c, "link", [insert(c, i, member)], [note(c, "login.link", member, by, null, { provider: i.provider, how }), linkedNotice(c, member, i), event(c, "notice", member)]);
    return "linked";
  } catch (e) {
    if (!/UNIQUE constraint failed: identities/i.test((e as Error).message)) throw e;
    return (await ownerOf(c, i)) === member ? "already" : "in_use";
  }
}

/** 拿掉一種登入方式。至少要留一種，不然以後進不來。 */
export async function unlink(c: Ctx, member: string, provider: Provider, by: string | null): Promise<void> {
  const mine = await rows<{ provider: Provider }>(c.vault, "SELECT provider FROM identities WHERE member_id = ?", member);
  if (!mine.some((x) => x.provider === provider)) fail(404, "not_linked", `這個帳號沒有接上 ${PROVIDER_NAME[provider]}`);
  if (mine.every((x) => x.provider === provider)) fail(409, "last_login", "這是你唯一的登入方式，拿掉以後就進不來了。請先加上另一種");
  await both(c, "unlink", [st("DELETE FROM identities WHERE member_id = ? AND provider = ?", member, provider)], [note(c, "login.unlink", member, by, null, { provider })]);
}

/** 我有哪幾種登入方式（信箱只給本人看）。 */
export const myLogins = async (c: Ctx, member: string): Promise<MyLogin[]> =>
  (await rows<{ provider: Provider; email: string | null; email_relay: number; linked_at: string; last_at: string | null }>(c.vault, "SELECT provider, email, email_relay, linked_at, last_at FROM identities WHERE member_id = ? ORDER BY linked_at, provider", member)).map((x) => ({
    provider: x.provider, name: PROVIDER_NAME[x.provider], email: x.email_relay ? null : x.email, linkedAt: x.linked_at, lastAt: x.last_at,
  }));

/**
 * 同一個「對方驗證過的真實信箱」剛好只有一位會員在用：回他是誰和他平常用哪幾種登入。
 * 舊接法（沒有畫面可以問）直接接上；新的大門只拿來提示「你以前是不是用 Google」，一樣要他自己確認一次。
 */
export async function sameEmail(c: Ctx, i: Identity): Promise<{ member: string; providers: Provider[] } | null> {
  const email = emailNorm(i.email);
  if (!email || !i.emailOk || i.relay) return null;
  const found = await rows<{ member_id: string }>(c.vault, "SELECT DISTINCT member_id FROM identities WHERE lower(email) = ? AND email_ok = 1 AND email_relay = 0 LIMIT 10", email);
  const alive = await inChunks(found.map((x) => x.member_id), 50, (part) => rows<{ id: string }>(c.roster, `SELECT id FROM persons WHERE id IN (${marks(part.length)}) AND state <> 'gone'`, ...part));
  if (alive.length !== 1) return null;
  const member = alive[0]!.id;
  return { member, providers: (await myLogins(c, member)).map((x) => x.provider) };
}
