/**
 * 邀請：朋友從邀請網址進來、第一次登入時，記下是誰邀請的，並把可以先填的欄位帶進來（都可以改，中心和獎銜照樣要有人按）。
 * 兩種來源：邀請人的公開代碼（專屬網址）、邀請卡（先幫朋友填好名字、中心、獎銜）。
 */
import type { Ctx } from "../env.ts";
import { Work } from "../lib/changes.ts";
import { randomToken } from "../lib/crypto.ts";
import { row, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cleanText } from "./check.ts";
import type { EditValue } from "./view.ts";
import { type Identity, IDENTITY_LABEL } from "./fields.ts";
import { loadPerson, type Person } from "./person.ts";
import { type Book, centerOf, pickCenter, pickRank, placeBook, systemOf } from "./place.ts";

export type CardRow = { id: string; by_id: string; name: string | null; identity: Identity | null; unit: string | null; rank: string | null; note: string | null; max_uses: number; uses: number; expires_at: string | null; created_at: string; ended_at: string | null };
export type Fill = { identity?: Identity; fields: Record<string, EditValue> };
type Came = { by: { id: string; name: string; avatar: string | null } | null; fill: Fill };

/** 公開代碼是誰（夫妻共用、不帶尾巴的，算排在前面的那一位）。 */
const memberOf = async (c: Ctx, code: string): Promise<string | null> => (await row<{ member_id: string }>(c.roster, "SELECT member_id FROM person_codes WHERE code = ?", code.trim().toUpperCase().slice(0, 30)))?.member_id ?? null;
const cardAlive = (c: Ctx, x: CardRow | null): x is CardRow => !!x && !x.ended_at && x.uses < x.max_uses && (!x.expires_at || x.expires_at > c.at);

/** 還沒填第一次資料的人才算；第一個邀請他的人為準，自己邀自己不算。 */
export async function invited(c: Ctx, me: Person, from: { code?: unknown; card?: unknown }, app: string): Promise<Came> {
  const none: Came = { by: null, fill: { fields: {} } };
  if (me.p.setup_at) return none;
  const card = typeof from.card === "string" && from.card ? await row<CardRow>(c.roster, "SELECT * FROM invite_cards WHERE id = ?", from.card.slice(0, 60)) : null;
  const used = card ? await row(c.roster, "SELECT 1 FROM invite_uses WHERE card = ? AND member_id = ?", card.id, me.p.id) : null;
  const usable = card && (used || cardAlive(c, card)) ? card : null;
  const who = me.p.invited_by ?? usable?.by_id ?? (typeof from.code === "string" && from.code ? await memberOf(c, from.code) : null);
  const by = who && who !== me.p.id ? await loadPerson(c, who) : null;
  if (!by || by.p.state !== "ok" || by.p.registered !== 1) return none;
  const w = new Work(c, "me.save", { by: me.p.id, app });
  if (w.set(me.p.id, "persons", { id: me.p.id }, me.p, { invited_by: by.p.id }))
    w.tell(by.p.id, "invite.joined", { title: "你邀請的朋友註冊了", body: usable?.name ? `${usable.name}剛剛登入，正在填資料` : "他正在填第一次的資料", link: "/me/invite" }, `invite:${me.p.id}`);
  if (usable && !used) w.also(st("INSERT OR IGNORE INTO invite_uses (card, member_id, at) VALUES (?, ?, ?)", usable.id, me.p.id, c.at), st("UPDATE invite_cards SET uses = uses + 1 WHERE id = ?", usable.id));
  await w.save();
  return { by: { id: by.p.id, name: by.p.display, avatar: by.p.avatar }, fill: fillFrom(by, usable?.by_id === by.p.id ? usable : null) };
}
/** 帶進來的欄位：先用邀請卡寫的，其他跟邀請人現在的一樣（系統、中心、上手、會後會小組）。 */
export function fillFrom(by: Person, card: CardRow | null): Fill {
  const up = (kind: "platinum" | "diamond" | "meeting"): EditValue => {
    const u = by.uplines[kind];
    return u?.target_id && (u.state === "linked" || u.state === "text") ? { id: u.target_id, text: u.target_label ?? u.target_name ?? u.text } : u?.state === "text" ? { id: null, text: u.text } : null;
  };
  const business = (by.p.identity ?? "business") === "business";
  const fields: Record<string, EditValue> = { app_referral: "friend", app_referral_detail: by.p.display };
  if (business) Object.assign(fields, { education_system: pickOr(systemOf(by.p)), education_center: pickOr(centerOf(by.p)), upline_platinum: up("platinum"), upline_diamond: up("diamond"), after_meeting_group: up("meeting") });
  if (card?.name) fields.legal_name = card.name;
  if (card?.unit) fields.education_center = { id: card.unit, text: null };
  if (card?.rank) fields.rank = card.rank;
  for (const [k, v] of Object.entries(fields)) if (v === null) delete fields[k];
  return { ...(card?.identity ? { identity: card.identity } : {}), fields };
}
const pickOr = (p: { id: string | null; text: string | null }): EditValue => (p.id || p.text ? p : null);

/** 邀請卡：先幫朋友填好名字、身分、中心、獎銜；預設一張給一個人用、30 天有效。 */
export async function makeCard(c: Ctx, me: string, v: Record<string, unknown>, b?: Book): Promise<CardRow> {
  const book = b ?? (await placeBook(c));
  const text = (x: unknown, max: number) => {
    const t = cleanText(x ?? "", max);
    return t.ok ? (t.value as string | null) : fail(422, "invalid_field", t.message);
  };
  const center = v.center ? pickCenter(book, v.center) : null;
  const uses = Math.min(200, Math.max(1, Math.trunc(Number(v.uses) || 1)));
  const days = Math.min(365, Math.max(1, Math.trunc(Number(v.days) || 30)));
  const x: CardRow = {
    id: randomToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 10), by_id: me, name: text(v.name, 50), identity: typeof v.identity === "string" && Object.hasOwn(IDENTITY_LABEL, v.identity) ? (v.identity as Identity) : null,
    unit: center?.id ?? null, rank: v.rank ? pickRank(book, v.rank) : null, note: text(v.note, 200), max_uses: uses, uses: 0, expires_at: new Date(c.now.getTime() + days * 86_400_000).toISOString(), created_at: c.at, ended_at: null,
  };
  const open = await row<{ n: number }>(c.roster, "SELECT COUNT(*) AS n FROM invite_cards WHERE by_id = ? AND created_at > ?", me, new Date(c.now.getTime() - 86_400_000).toISOString());
  if ((open?.n ?? 0) >= 100) return fail(429, "too_many", "今天已經做了 100 張邀請卡，請明天再做");
  const { id, ...rest } = x;
  const w = new Work(c, "me.card", { by: me, app: null });
  w.add(me, "invite_cards", { id }, rest);
  await w.save();
  return x;
}
export type CardView = CardRow & { url: string; people: { id: string; name: string; avatar: string | null; at: string }[]; alive: boolean };
/** 我做過的邀請卡，還有誰用了。 */
export async function myCards(c: Ctx, me: string): Promise<Omit<CardView, "url">[]> {
  const list = await rows<CardRow>(c.roster, "SELECT * FROM invite_cards WHERE by_id = ? ORDER BY created_at DESC LIMIT 200", me);
  const uses = await rows<{ card: string; id: string; name: string; avatar: string | null; at: string }>(c.roster, "SELECT u.card, p.id, p.display AS name, p.avatar, u.at FROM invite_cards k JOIN invite_uses u ON u.card = k.id JOIN persons p ON p.id = u.member_id WHERE k.by_id = ? ORDER BY u.at", me);
  return list.map((x) => ({ ...x, alive: cardAlive(c, x), people: uses.filter((u) => u.card === x.id).map(({ card: _card, ...u }) => u) }));
}
export async function endCard(c: Ctx, me: string, id: unknown): Promise<void> {
  const x = await row<CardRow>(c.roster, "SELECT * FROM invite_cards WHERE id = ? AND by_id = ?", String(id ?? ""), me);
  if (!x) return fail(404, "not_found", "找不到這張邀請卡");
  const w = new Work(c, "me.card", { by: me, app: null });
  w.set(me, "invite_cards", { id: x.id }, x, { ended_at: c.at });
  await w.save();
}
/** 用我的邀請註冊的人：什麼時候來的、第一次的資料填好了沒有。 */
export async function invitees(c: Ctx, me: string): Promise<{ list: { id: string; name: string; avatar: string | null; at: string; done: string | null }[]; total: number }> {
  const list = await rows<{ id: string; name: string; avatar: string | null; at: string; done: string | null }>(
    c.roster, "SELECT id, display AS name, avatar, created_at AS at, setup_at AS done FROM persons WHERE invited_by = ? AND state = 'ok' AND registered = 1 ORDER BY created_at DESC", me,
  );
  return { list: list.slice(0, 500), total: list.length };
}
/** 還沒登入的人打開邀請網址：只回邀請人的名字、頭像，和卡片上寫的名字。 */
export async function inviteInfo(c: Ctx, from: { code?: unknown; card?: unknown }): Promise<{ by: { name: string; avatar: string | null; code: string | null } | null; name: string | null; ended: boolean }> {
  const card = typeof from.card === "string" && from.card ? await row<CardRow>(c.roster, "SELECT * FROM invite_cards WHERE id = ?", from.card.slice(0, 60)) : null;
  const who = card?.by_id ?? (typeof from.code === "string" && from.code ? await memberOf(c, from.code) : null);
  const by = who ? await loadPerson(c, who) : null;
  const ok = by && by.p.state === "ok" && by.p.registered === 1;
  return { by: ok ? { name: by.p.display, avatar: by.p.avatar, code: by.code?.code ?? null } : null, name: cardAlive(c, card) ? card.name : null, ended: !!card && !cardAlive(c, card) };
}
