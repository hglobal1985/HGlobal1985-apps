/**
 * 訂閱通知（杜杜龍 2026-12-23：「訂閱和被訂閱，都要在站內的聊天訊息裡面通知雙方」）。
 * 全站每一種訂閱（會員頻道、中心、系列、課程／教材清單、檔案下載的標籤）按下訂閱時都呼叫 announceSubscribed，不可各自另寫：
 * - 訂閱的人收到一則「你訂閱了…」（sub_ok：剛剛自己按的，手機不響、不寄 Email，只留在聊天裡）。
 * - 被訂閱的一方收到「有新的訂閱者」（sub_new：手機會響；同一個對象同一天的新訂閱者併成一則）。
 * 顯示在 聊天 › AI助理(報名與審核)。
 *
 * 被訂閱的一方是誰：
 * - 會員頻道＝頻道主人。
 * - 中心＝該中心會長；沒有登記會長＝該中心小編；都沒有＝總部。
 * - 系列、課程、教材清單＝建立課程的人；查不到建立者＝總部。
 * - 檔案下載的標籤＝總部。
 *
 * 不重複打擾：同一個人對同一個對象只通知一次（取消再訂閱不會再發；以「你訂閱了…」那一則還在不在判斷，通知保存 90 天）；
 * 取消訂閱不通知；自己訂閱自己的頻道、或自己負責的內容，不通知「被訂閱」。
 */
import type { NoticeType } from "../contract.ts";
import { centerKey, centerList, lookupLegalNames } from "../central.ts";
import { type Ctx, type Session, adminSubs, notifyMerged, notifyOnce, presidentSubs, twDay } from "./base.ts";

export type SubTarget =
  | { kind: "channel"; owner: string }
  | { kind: "center"; label: string }
  | { kind: "series"; name: string }
  | { kind: "course"; id: string }
  | { kind: "brand"; id: string; name: string };

/** 向會員中心問本名最多等這麼久；等不到就先用暱稱，不讓按鈕卡住。 */
const NAME_WAIT_MS = 1500;

async function namesOf(ctx: Ctx, subs: string[]): Promise<(sub: string) => string> {
  const [legal, nick] = await Promise.all([
    Promise.race([lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, subs).catch(() => new Map<string, string>()), new Promise<Map<string, string>>((r) => setTimeout(() => r(new Map()), NAME_WAIT_MS))]),
    ctx.db.prepare(`SELECT sub, name FROM member_profiles WHERE sub IN (${subs.map(() => "?").join(",")})`).bind(...subs).all<{ sub: string; name: string | null }>().then((r) => new Map(r.results.map((x) => [x.sub, x.name ?? ""]))),
  ]);
  return (sub) => legal.get(sub) || nick.get(sub) || (sub === ctx.session?.sub ? ctx.session.name : "") || "會員";
}

/** 中心名稱是不是真的有這個中心（只認中央的中心清單）：不讓人用亂打的名字發通知給總部。問不到＝先不通知中心那一方。 */
async function realCenter(s: Session, label: string): Promise<boolean> {
  if (s.kind !== "central") return true;
  return (await centerList(s.token).catch(() => [] as string[])).some((x) => centerKey(x) === centerKey(label));
}

type Plan = { key: string; /** 訂閱的人看到的標題、內容、點了去哪裡。 */ mine: string; more: string; link: string; /** 被訂閱的一方看到的標題、點了去哪裡、是哪些人。 */ theirs: string; theirLink: string; to: string[] };

async function planOf(ctx: Ctx, s: Session, t: SubTarget, nameOf: (sub: string) => string): Promise<Plan | null> {
  const db = ctx.db;
  const orHq = async (subs: string[]) => (subs.length ? subs : adminSubs(db));
  const subsOf = async (sql: string, ...args: string[]) => (await db.prepare(sql).bind(...args).all<{ sub: string }>()).results.map((r) => r.sub);
  if (t.kind === "channel")
    return { key: `channel:${t.owner}`, mine: `你訂閱了「${nameOf(t.owner)}」的頻道`, more: "這個頻道有新內容時，會在這裡通知你。", link: `/people?sub=${encodeURIComponent(t.owner)}`, theirs: "你的頻道有新的訂閱者", theirLink: "/learning?subs=1", to: [t.owner] };
  if (t.kind === "center") {
    const key = centerKey(t.label);
    const name = t.label.replace(/\s*\d+\s*$/, "");
    const link = `/courses?center=${encodeURIComponent(t.label)}`;
    const real = await realCenter(s, t.label);
    const heads = real ? await presidentSubs(db, key) : [];
    const to = !real ? [] : heads.length ? heads : await orHq(await subsOf("SELECT member_sub AS sub FROM course_editors WHERE center_key = ?", key));
    return { key: `center:${key}`, mine: `你訂閱了「${name}」`, more: "這個中心有新課程或新課表時，會在這裡通知你。", link, theirs: `「${name}」有新的訂閱者`, theirLink: link, to };
  }
  if (t.kind === "series") {
    const name = t.name.trim();
    const link = `/series/${encodeURIComponent(name)}`;
    const rows = (await db.prepare("SELECT DISTINCT COALESCE(created_by_sub, '') AS sub FROM courses WHERE series = ?").bind(name).all<{ sub: string }>()).results;
    // 沒有任何課程的系列名稱（亂打的）：不通知任何人。
    if (!rows.length) return null;
    return { key: `series:${name}`, mine: `你訂閱了系列「${name}」`, more: "這個系列有新課程或新內容時，會在這裡通知你。", link, theirs: `系列「${name}」有新的訂閱者`, theirLink: link, to: await orHq(rows.map((r) => r.sub).filter(Boolean)) };
  }
  if (t.kind === "course") {
    const c = await db.prepare("SELECT title, is_list, COALESCE(created_by_sub, '') AS sub FROM courses WHERE id = ?").bind(t.id).first<{ title: string; is_list: number; sub: string }>();
    if (!c) return null;
    const noun = c.is_list === 1 ? "教材清單" : "課程";
    const title = c.title.replace(/\s+/g, " ").trim();
    return { key: `course:${t.id}`, mine: `你訂閱了${noun}「${title}」`, more: "有新章節或新教材時，會在這裡通知你。", link: `/course/${t.id}`, theirs: `${noun}「${title}」有新的訂閱者`, theirLink: `/course/${t.id}`, to: await orHq(c.sub ? [c.sub] : []) };
  }
  const link = `/files?brand=${encodeURIComponent(t.id)}`;
  return { key: `brand:${t.id}`, mine: `你訂閱了檔案下載的「${t.name}」`, more: "有新素材時，會在這裡通知你。", link, theirs: `檔案下載「${t.name}」有新的訂閱者`, theirLink: link, to: await adminSubs(db) };
}

const OK: NoticeType = "sub_ok";
const NEW: NoticeType = "sub_new";

/** 剛按下訂閱（不是取消）時呼叫。通知發不出去不影響訂閱本身。 */
export async function announceSubscribed(ctx: Ctx, s: Session, t: SubTarget): Promise<void> {
  if (t.kind === "channel" && t.owner === s.sub) return; // 自己訂閱自己：兩邊都是同一個人，不通知
  try {
    const nameOf = await namesOf(ctx, t.kind === "channel" ? [s.sub, t.owner] : [s.sub]);
    const p = await planOf(ctx, s, t, nameOf);
    if (!p) return;
    const first = await notifyOnce(ctx.db, s.sub, OK, `sub-ok:${p.key}`, p.mine, p.more, p.link).run();
    if (!first.meta?.changes) return; // 之前訂閱過、已經通知過雙方
    const stmts = [...new Set(p.to)].filter((x) => x !== s.sub).flatMap((x) => notifyMerged(ctx.db, x, NEW, `sub-new:${p.key}:${twDay()}`, 24 * 60, p.theirs, nameOf(s.sub), p.theirLink, true));
    if (stmts.length) await ctx.db.batch(stmts);
  } catch (e) {
    console.error("subscribe notice", e instanceof Error ? e.message : "error");
  }
}
