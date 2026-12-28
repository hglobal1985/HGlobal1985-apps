/**
 * 中心的信箱（@center:中心編號）：中心廣播從這裡發出，會員回覆也進到這裡。
 * 看得到的人：總部的人（全部中心）、那個中心有職務的人、那個中心的小編。職務在會員中心、小編在行動大學，這裡只讀、不另外記。
 */
import type { Base } from "../../kernel/base.ts";
import { hqMembers, rolesList, unitById } from "../../kernel/org.ts";
import { type Card, type ChatPeer, HQ_PEER, type RoleCode, isHq } from "../../shared.ts";
import { bookOf, centersList, coverPics, nameOf } from "../centers/data.ts";

const POSTS: readonly RoleCode[] = ["president", "chief", "reviewer", "course", "sound", "ticket", "activity"];
/** 預覽版：正式版還不認得中心的對話，會員的聊天清單會壞掉，所以這裡不開新的中心對話、中心廣播也只先存著。 */
export const held = (b: Base): boolean => b.env.PREVIEW === "1";
export const HELD = "這裡是預覽版，還不能用中心的身分聊天；正式上線後就可以";

/** 會員看到的這個中心：名字、中心的照片（沒有照片的由畫面放中心圖示）。 */
export async function centerPeer(b: Base, role: string, unit: string): Promise<ChatPeer> {
  const [u, book] = await Promise.all([unitById(b, unit).catch(() => null), bookOf(b).catch(() => null)]);
  const name = u ? (book ? nameOf(book, u) : u.name) : "教育中心";
  return { ...HQ_PEER, id: role, name, avatar: (book && u && coverPics(book, u.id)[0]?.src) || null };
}

/** 這個人自己有職務（或是小編）的中心。小編只在還屬於那個中心時才算。 */
export async function ownUnits(b: Base, me: Card): Promise<string[]> {
  const { editors } = await b.catalog();
  const posts = me.roles.filter((r) => POSTS.includes(r.role) && r.unit).map((r) => r.unit!);
  return [...new Set([...posts, ...editors.filter((e) => e.member === me.id && e.unit === me.center?.id).map((e) => e.unit)])];
}
export type Desk = { id: string; name: string; mine: boolean };
/** 我看得到哪幾個中心的信箱：自己的在前面，總部的人再加上其他全部。 */
export async function desksOf(b: Base, me: Card): Promise<Desk[]> {
  const own = await ownUnits(b, me);
  const hq = isHq(me);
  if (!own.length && !hq) return [];
  const [all, book] = await Promise.all([centersList(b), bookOf(b)]);
  const list = all.filter((u) => u.kind === "center" && (hq || own.includes(u.id))).map((u) => ({ id: u.id, name: nameOf(book, u), mine: own.includes(u.id) }));
  return [...list.filter((x) => x.mine), ...list.filter((x) => !x.mine)];
}
export const mayCenter = async (b: Base, me: Card, unit: string): Promise<boolean> => (await desksOf(b, me)).some((x) => x.id === unit);

/** 這位負責的中心（只知道會員編號時）：名單上有他才去問他的資料，一般會員不用多問。 */
export async function ownUnitsById(b: Base, member: string): Promise<string[]> {
  const [roles, { editors }] = await Promise.all([rolesList(b).catch(() => []), b.catalog()]);
  if (!roles.some((r) => r.member === member && POSTS.includes(r.role)) && !editors.some((e) => e.member === member)) return [];
  const card = await b.roster.card(member).catch(() => null);
  return card ? ownUnits(b, card) : [];
}
/** 這個中心的信箱誰在看：有職務的人和小編要提醒；總部的人只更新畫面（calm），不然每個中心的訊息都會吵到他們。 */
export async function watchersOfCenter(b: Base, unit: string): Promise<{ id: string; calm: boolean }[]> {
  const [roles, { editors }, hq] = await Promise.all([rolesList(b).catch(() => []), b.catalog(), hqMembers(b).catch(() => [])]);
  const maybe = [...new Set([...roles.filter((r) => r.unit === unit && POSTS.includes(r.role)).map((r) => r.member), ...editors.filter((e) => e.unit === unit).map((e) => e.member)])];
  // 那兩份名單會晚一點點才更新：再看一次他現在的資料，剛被拿掉職務的就不送。
  const cards = await b.roster.cards([...maybe, ...hq]).catch(() => null);
  const own: string[] = [];
  for (const id of maybe) {
    const card = cards?.get(id);
    if (!cards || (card && (await ownUnits(b, card)).includes(unit))) own.push(id);
  }
  return [...own.map((id) => ({ id, calm: false })), ...hq.filter((id) => !own.includes(id) && (!cards || isHq(cards.get(id)))).map((id) => ({ id, calm: true }))];
}
