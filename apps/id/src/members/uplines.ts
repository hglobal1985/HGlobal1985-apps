/**
 * 上手（推薦人、上手白金、上手鑽石、皇冠大使、會後會小組白金領導人）：填了馬上生效。
 * - 從名單選：確定是誰（linked）。
 * - 只打名字：剛好只有一位這樣叫就先當他（text，還要請杜杜龍按「對」）；好幾位同名，請他選；沒有這個人，先留文字，以後有人註冊會自動接上。
 */
import type { NamePerson } from "../../../../packages/shared/src/id-api.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import type { Work } from "../lib/changes.ts";
import { marks, rows, st } from "../lib/db.ts";
import { Fail, fail } from "../lib/errors.ts";
import { type Once, once } from "../lib/once.ts";
import { CARD_COLUMNS, CARD_FROM, type CardRow, toCard } from "../roster/card.ts";
import { warmUp } from "../roster/handler.ts";
import { cleanText } from "./check.ts";
import { FIELDS, NONE, UNKNOWN, type UplineKind, VARIES } from "./fields.ts";
import { FIND_NAMES, isNoName } from "./names.ts";
import type { Person, UplineRow } from "./person.ts";

export const UPLINE_LABEL = Object.fromEntries(FIELDS.flatMap((f) => (f.kind ? [[f.kind, f.label]] : []))) as Record<UplineKind, string>;
/** 錯誤要說是哪一欄：用畫面上那一欄的鍵。 */
const KEY = Object.fromEntries(FIELDS.flatMap((f) => (f.kind ? [[f.kind, f.key]] : []))) as Record<UplineKind, string>;
export type NextUpline = Pick<UplineRow, "target_id" | "text" | "norm" | "state">;
/** 要排進「認名字」請杜杜龍按的。 */
type Ask = { norm: string; text: string; suggest: string | null };
type Found = { norm: string; id: string; dist: string; display: string; registered: number };
type Mode = { /** 同名時：ask＝請他選、keep＝先留文字（舊接法、匯入沒辦法問）。 */ same: "ask" | "keep"; /** 一次改很多位：同樣的查詢只問一次。 */ once?: Once };

/** 畫面送 { id } 或 { text }，舊接法只送字。 */
const read = (raw: unknown): { id: string } | { text: unknown } => {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const x = raw as { id?: unknown; text?: unknown };
    if (typeof x.id === "string" && x.id) return { id: x.id };
    return { text: x.text ?? null };
  }
  return { text: raw };
};
const STATE: Record<string, NextUpline["state"]> = { [NONE]: "none", [UNKNOWN]: "unknown", [VARIES]: "varies" };

/** 同名的幾位：給畫面列出來請他選。 */
async function whoAre(c: Ctx, ids: string[]): Promise<NamePerson[]> {
  const [{ ladder }, list] = await Promise.all([warmUp(c.roster), rows<CardRow>(c.roster, `SELECT ${CARD_COLUMNS} FROM ${CARD_FROM} WHERE p.id IN (${marks(ids.length)}) ORDER BY r.level DESC, p.id`, ...ids)]);
  return list.map((x) => toCard(c.issuer, ladder, x)).map((p) => ({ id: p.id, name: p.name, sub: [p.rankName, p.center?.name, p.registered ? null : "還沒註冊"].filter(Boolean).join(" · "), registered: p.registered }));
}

/** 每一種上手要存成什麼；null＝清掉。 */
export async function pickUplines(c: Ctx, x: Person, want: Partial<Record<UplineKind, unknown>>, mode: Mode): Promise<{ next: Partial<Record<UplineKind, NextUpline | null>>; asks: Ask[]; /** 從名單選的人現在顯示的名字。 */ shown: Map<string, string> }> {
  const list = (Object.entries(want) as [UplineKind, unknown][]).map(([kind, raw]) => {
    const r = read(raw);
    if ("id" in r) return { kind, id: r.id, text: null as string | null };
    const t = cleanText(r.text ?? "", 50);
    if (!t.ok) return fail(422, "invalid_field", `${UPLINE_LABEL[kind]}：${t.message}`, { field: KEY[kind], reason: t.reason });
    return { kind, id: null, text: t.value as string | null };
  });
  // 說過「不是我的團隊」的人（連同他的配偶）：再填他，不會又接回去；換成別人才算
  const off = Object.values(x.uplines).flatMap((u) => (u?.state === "refused" && u.target_id ? [u.target_id] : []));
  const ids = [...new Set([...list.flatMap((q) => (q.id ? [q.id] : [])), ...off])];
  const norms = [...new Set(list.flatMap((q) => (q.text && !STATE[q.text] ? [norm(q.text)] : [])))];
  const [people, names, known] = await Promise.all([
    ids.length ? once(mode.once, `ids ${ids.join(" ")}`, () => rows<{ id: string; dist: string; display: string; state: string; registered: number; legal_name: string | null }>(c.roster, `SELECT id, dist, display, state, registered, legal_name FROM persons WHERE id IN (${marks(ids.length)})`, ...ids)) : [],
    norms.length ? once(mode.once, `names ${norms.join(" ")}`, () => rows<Found>(c.roster, FIND_NAMES(marks(norms.length)), ...norms)) : [],
    norms.length ? once(mode.once, `links ${norms.join(" ")}`, () => rows<{ norm: string; state: string; target_id: string | null; suggest_id: string | null }>(c.roster, `SELECT norm, state, target_id, suggest_id FROM name_links WHERE norm IN (${marks(norms.length)})`, ...norms)) : [],
  ]);
  const next: Partial<Record<UplineKind, NextUpline | null>> = {};
  const asks: Ask[] = [];
  const shown = new Map<string, string>();
  const offDists = new Set(people.filter((p) => off.includes(p.id)).map((p) => p.dist));
  const refused = (dist: string, kind: UplineKind): boolean => {
    if (!offDists.has(dist) || kind === "referrer") return false;
    return mode.same === "ask" ? fail(409, "not_my_team", `${UPLINE_LABEL[kind]}：這位說你不在他的團隊裡，請選別位；如果是誤會，請直接和他說一聲`, { field: KEY[kind] }) : true;
  };
  for (const q of list) {
    if (q.id) {
      const p = people.find((y) => y.id === q.id && y.state !== "gone") ?? fail(404, "no_member", `${UPLINE_LABEL[q.kind]}：找不到這個人，請重新選一次`, { field: KEY[q.kind] });
      if (p.dist === x.p.dist) fail(422, "self", `${UPLINE_LABEL[q.kind]}：不能選自己或配偶`, { field: KEY[q.kind] });
      shown.set(p.id, p.display);
      // 他還沒填本名：只記是誰，不把登入帳號的名稱當成名字存下來
      if (!refused(p.dist, q.kind)) next[q.kind] = { target_id: p.id, ...(isNoName(p) ? { text: null, norm: null } : { text: p.display, norm: norm(p.display) }), state: "linked" };
    } else if (!q.text) next[q.kind] = null;
    else if (STATE[q.text]) {
      if (q.text === VARIES && q.kind !== "meeting") fail(422, "invalid_field", `${UPLINE_LABEL[q.kind]}：沒有請選「無」，不知道請選「不知道」`, { field: KEY[q.kind] });
      next[q.kind] = { target_id: null, text: null, norm: null, state: STATE[q.text]! };
    } else {
      const n = norm(q.text);
      const decided = known.find((k) => k.norm === n);
      const who = names.filter((f) => f.norm === n && f.dist !== x.p.dist && !(decided?.state === "no" && decided.suggest_id === f.id));
      const dists = [...new Set(who.map((f) => f.dist))];
      if (decided?.state === "yes" && decided.target_id) next[q.kind] = { target_id: decided.target_id, text: q.text, norm: n, state: "linked" };
      else if (dists.length > 1 && mode.same === "ask") {
        const choices = await whoAre(c, [...new Map(who.map((f) => [f.dist, f.id])).values()]);
        fail(409, "same_name", `有${dists.length}位「${q.text}」，請選是哪一位`, { field: KEY[q.kind], text: q.text, choices });
      } else {
        const hit = dists.length === 1 ? who[0]! : null;
        if (hit && refused(hit.dist, q.kind)) continue;
        next[q.kind] = { target_id: hit?.id ?? null, text: q.text, norm: n, state: "text" };
        if (!decided) asks.push({ norm: n, text: q.text, suggest: hit?.id ?? null });
      }
    }
  }
  return { next, asks, shown };
}

/** 由近到遠：越後面的越上面。會後會小組不是上下的關係，不在裡面。 */
const HIGH: UplineKind[] = ["referrer", "platinum", "diamond", "crown"];
/** 這個人（和配偶）自己填的上手是哪幾筆直銷權。 */
const above = (c: Ctx, id: string, m: Once): Promise<{ dist: string }[]> =>
  once(m, `above ${id}`, () => rows(c.roster, "SELECT t.dist FROM persons a JOIN persons b ON b.dist = a.dist JOIN uplines u ON u.member_id = b.id JOIN persons t ON t.id = u.target_id WHERE a.id = ? AND u.kind <> 'meeting' AND u.state <> 'refused'", id));
/**
 * 同樣幾位上手一次填給很多位時，哪一種不能放在這一位身上、為什麼（其他的照填）。
 * 和改一位時同一套檢查，再加一個一次改很多位才容易碰到的：兩個人變成互為上手。
 */
export async function uplineStops(c: Ctx, x: Person, want: Partial<Record<UplineKind, unknown>>, m: Once): Promise<{ kind: UplineKind; why: string }[]> {
  const stops: { kind: UplineKind; why: string }[] = [];
  const targets = new Map<UplineKind, string>();
  /** 他自己是這次選的哪一種上手（越後面的越高）；-1＝都不是。 */
  let me = -1;
  for (const [kind, raw] of Object.entries(want) as [UplineKind, unknown][]) {
    try {
      const { next } = await pickUplines(c, x, { [kind]: raw }, { same: "ask", once: m });
      if (next[kind]?.target_id) targets.set(kind, next[kind].target_id);
    } catch (e) {
      if (!(e instanceof Fail) || (e.code !== "self" && e.code !== "not_my_team")) throw e;
      if (e.code === "self") me = Math.max(me, HIGH.indexOf(kind));
      stops.push({ kind, why: e.code === "self" ? "上手不能選自己或配偶" : "這位說過他不在自己的團隊裡" });
    }
  }
  for (const [kind, id] of targets) {
    if (!HIGH.includes(kind)) continue;
    // 他自己就是這次選的上手鑽石：比鑽石低的（白金、推薦人）不會是他的上手
    if (HIGH.indexOf(kind) < me) stops.push({ kind, why: `他（或配偶）就是這次選的${UPLINE_LABEL[HIGH[me]!]}` });
    else if ((await above(c, id, m)).some((a) => a.dist === x.p.dist)) stops.push({ kind, why: "對方的上手就是他，會變成互為上手" });
  }
  return stops;
}

const now = (x: UplineRow): NextUpline => ({ target_id: x.target_id, text: x.text, norm: x.norm, state: x.state });
const same = (a: NextUpline | null, b: NextUpline | null): boolean => !!a === !!b && (!a || !b || (a.state === b.state && a.target_id === b.target_id && (a.target_id !== null || a.norm === b.norm)));
/** 寫進去；回真的有變的是哪幾種。 */
export function uplinesWork(w: Work, x: Person, picked: Awaited<ReturnType<typeof pickUplines>>): UplineKind[] {
  const changed: UplineKind[] = [];
  for (const [kind, next] of Object.entries(picked.next) as [UplineKind, NextUpline | null][]) {
    const had = x.uplines[kind] ?? null;
    const before = had ? now(had) : null;
    if (same(before, next)) continue;
    const row = next ? { ...next, updated_at: w.c.at } : null;
    w.put(x.p.id, "uplines", { member_id: x.p.id, kind }, before ? { ...before, updated_at: w.c.at } : null, row);
    if (next) x.uplines[kind] = { member_id: x.p.id, kind, ...next, target_name: picked.shown.get(next.target_id ?? "") ?? next.text, target_label: null };
    else delete x.uplines[kind];
    changed.push(kind);
  }
  for (const a of picked.asks) w.derive(st("INSERT INTO name_links (norm, text, suggest_id, reason, state, at) VALUES (?, ?, ?, ?, 'waiting', ?) ON CONFLICT (norm) DO NOTHING", a.norm, a.text, a.suggest, a.suggest ? "名字一樣" : null, w.c.at));
  return changed;
}
/** 給人看的上手：對方是夫妻就顯示「甲&乙」（會後會小組可以是一個人）；還沒確定是誰就顯示他打的字。 */
export const uplineText = (kind: UplineKind, u: UplineRow | undefined): string | null => {
  if (!u) return null;
  if (u.state === "none") return NONE;
  if (u.state === "unknown") return UNKNOWN;
  if (u.state === "varies") return VARIES;
  if (u.state === "refused") return null;
  return u.target_id ? ((kind === "meeting" ? null : u.target_label) ?? u.target_name ?? u.text) : u.text;
};

/** 「不是我的團隊」：被填成上手的人自己拿掉。之後他要換別人才算。 */
export async function refuse(w: Work, me: { id: string; dist: string }, member: string): Promise<number> {
  const list = await rows<UplineRow>(
    w.c.roster,
    "SELECT u.member_id, u.kind, u.target_id, u.text, u.norm, u.state FROM persons a JOIN persons t ON t.dist = a.dist JOIN uplines u ON u.target_id = t.id WHERE a.id = ? AND u.member_id = ? AND u.kind <> 'referrer' AND u.state <> 'refused'",
    me.id, member,
  );
  if (!list.length) return fail(404, "not_found", "這位會員沒有把你填成上手");
  for (const u of list) w.set(member, "uplines", { member_id: member, kind: u.kind }, now(u), { state: "refused" });
  w.touch(member, ...list.map((u) => FIELDS.find((f) => f.kind === u.kind)!.key));
  return list.length;
}
