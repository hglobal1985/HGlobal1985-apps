/** Line雲端頻道（找課的一列）：全站會員分享的檔案，照他的喜好排成一條往下滑的動態牆。 */
import { type ChannelCard, type ChannelEvent, type ChannelFollow, type ChannelPage, type ChannelTune, type Tile, seeded, wordsOf } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, rows, st, write } from "../../kernel/db.ts";
import { peersOf } from "../chat/people.ts";
import { followOf } from "../social/follow.ts";
import { memberIn } from "./page.ts";
import { type Cand, type Taste, groupOf, interestIn, lineUp } from "./rank.ts";
import { rawUrl } from "./raw.ts";
import { filesOf, refOf, thumbOf } from "./rows.ts";
import { type Lock, eyesOf, lockText } from "./see.ts";
import { fileTile } from "./tiles.ts";

/** 最多從最新的幾個檔案裡挑；一輪最多排幾個。 */
const POOL = 3000;
const ROUND = 500;
const KEEP = 60_000;
type Pooled = Cand & Lock & { /** 找的時候比對的字。 */ name: string };
/** 可以進頻道的：私密的、聊天傳的、還沒選要給誰看的都不算。 */
const OPEN = "f.deleted_at IS NULL AND f.pending = 0 AND f.level <> 'private' AND substr(f.folder_id, 1, 5) <> 'chat-' AND f.owner_id <> 'depot'";

/**
 * 候選的檔案（每個人共用，一分鐘內不重讀）：私密的、聊天傳的、還沒選要給誰看的都不進來；
 * 每個人看不看得到，之後再一個一個問 see.ts。
 */
async function poolOf(b: Base): Promise<Map<string, Pooled>> {
  const had = b.mem.note<Map<string, Pooled>>("channel:pool");
  if (had) return had;
  const list = await rows<{ id: string; name: string; owner_id: string; kind: string; tags_json: string | null; level: string; rule_json: string | null; created_at: string; pop: number }>(
    b.db,
    `SELECT f.id, f.name, f.owner_id, f.kind, f.tags_json, f.level, f.rule_json, f.created_at, COALESCE(n.likes + n.guest_likes + n.views, 0) AS pop
     FROM locker_files f INDEXED BY locker_files_new LEFT JOIN counts n ON n.kind = 'file' AND n.target_id = f.id
     WHERE ${OPEN} ORDER BY f.created_at DESC LIMIT ${POOL}`,
  );
  const out = new Map(list.map((r) => [markOf(r.id), { id: r.id, name: r.name.toLowerCase(), owner: r.owner_id, owner_id: r.owner_id, level: r.level, rule_json: r.rule_json, kind: groupOf(r.kind), tags: parse<string[]>(r.tags_json, []), at: Date.parse(r.created_at), pop: r.pop }]));
  b.mem.keep("channel:pool", out, KEEP);
  return out;
}
/** 檔案編號縮成五個字：排好的順序直接放在「下一批」的記號裡，往下滑時不會重排、也不用再讀一次喜好。 */
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function markOf(id: string): string {
  let [a, z] = [2166136261, 5381];
  for (const ch of id) ((a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0), (z = (Math.imul(z, 33) ^ ch.charCodeAt(0)) >>> 0));
  return [a, a >>> 6, a >>> 12, a >>> 18, z].map((n) => ABC[n & 63]).join("");
}

/** 找課的「LINE頻道」那一區：最新的幾個，每個人看到的一樣；打不開的寫原因。只翻最新的一小疊，不用把候選的幾千個都讀一遍。 */
export async function newestFiles(c: Ctx, n: number): Promise<Tile[]> {
  type Row = Lock & { id: string };
  let list = c.mem.note<Row[]>("channel:newest");
  if (!list) {
    list = await rows<Row>(c.db, `SELECT id, owner_id, level, rule_json FROM locker_files f INDEXED BY locker_files_new WHERE ${OPEN} ORDER BY f.created_at DESC LIMIT ?`, n * 5);
    c.mem.keep("channel:newest", list, KEEP);
  }
  const first = await eyesOf(c, list);
  const show = await filesOf(c, list.filter((x) => first.listed(x)).slice(0, n).map((x) => x.id));
  // 這一分鐘內可能改過誰看得到：用剛讀到的再判斷一次。
  const [eyes, who] = await Promise.all([eyesOf(c, show), peersOf(c, [...new Set(show.map((r) => r.owner_id))])]);
  return Promise.all(show.filter((r) => eyes.listed(r)).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => fileTile(c.env, r, who.get(r.owner_id)!.name, lockText(c, eyes, r))));
}

/** 只看哪一種、只找哪些字：照同一個喜好的順序，不符合的先拿掉。 */
function only(c: Ctx, pool: ReadonlyMap<string, Pooled>): ReadonlyMap<string, Pooled> {
  const [kind, words] = [c.q("kind"), wordsOf((c.q("q") ?? "").slice(0, 60).toLowerCase())];
  if (!kind && !words.length) return pool;
  return new Map([...pool].filter(([, x]) => (!kind || x.kind === kind) && words.every((w) => x.name.includes(w))));
}
/** GET /channel?kind=&q=&after=：kind＝CHANNEL_KINDS 的一種。 */
export async function feed(c: Ctx): Promise<ChannelPage> {
  const [pool, s] = await Promise.all([poolOf(c), c.settings("channel")]);
  const after = /^(?:[\w-]{5}){1,600}$/.exec(c.q("after") ?? "")?.[0];
  const marks = after ? after.match(/.{5}/g)! : await draw(c, only(c, pool));
  const out: ChannelCard[] = [];
  let rest = marks;
  // 這段時間被刪掉、改成看不到的會少幾張，補滿一頁；最多補三次。
  for (let round = 0; round < 3 && rest.length && out.length < s.pageSize; round++) {
    const take = rest.slice(0, s.pageSize - out.length);
    rest = rest.slice(take.length);
    out.push(...(await cards(c, take.flatMap((m) => pool.get(m)?.id ?? []))));
  }
  return { items: out, next: rest.length ? rest.join("") : null };
}
/** 後台試排：還沒發布的規則，用自己的喜好排起來前幾個是誰。隨機的那幾格固定同一種，改一個數字才看得出差在哪裡。 */
export async function tryTune(c: Ctx, tune: ChannelTune, n = 12): Promise<ChannelCard[]> {
  const pool = await poolOf(c);
  const marks = await draw(c, pool, tune, 1);
  return cards(c, marks.slice(0, n).flatMap((m) => pool.get(m)?.id ?? []));
}
async function draw(c: Ctx, pool: ReadonlyMap<string, Pooled>, tune?: ChannelTune, seed = Math.floor(Math.random() * 2 ** 31)): Promise<string[]> {
  const list = [...pool.values()];
  const [eyes, mine, s] = await Promise.all([eyesOf(c, list), tastesOf(c), tune ?? c.settings("channel")]);
  const seen = new Set(mine.filter((t) => t.sec !== undefined && t.at >= c.ms - s.seenHours * 3_600_000).map((t) => t.id));
  const at = new Map(list.map((x) => [x.id, x]));
  const rand = seeded(seed);
  const line = (open: boolean) => lineUp(s, list.filter((x) => eyes.listed(x) && eyes.can(x) === open), { interest: interestIn(s, mine, at, c.ms), seen, now: c.ms, rand });
  // 每個人都看得到全部的清單：打得開的先，打不開的接在後面（寫原因）。
  return [...line(true), ...line(false)].slice(0, ROUND).map((x) => markOf(x.id));
}
/** 他喜歡什麼：讚、收藏、停下來看。訪客沒有，照新的和熱門的排。 */
async function tastesOf(c: Ctx): Promise<Taste[]> {
  const me = c.viewer?.id;
  if (!me) return [];
  const [[likes, saves], seen] = await Promise.all([
    many<[{ id: string; at: string }, { id: string; at: string }]>(
      c.db,
      st(c.db, "SELECT target_id AS id, at FROM likes WHERE member_id = ? AND kind = 'file' ORDER BY at DESC LIMIT 300", me),
      st(c.db, "SELECT i.ref AS id, i.at FROM lists l JOIN list_items i ON i.list_id = l.id AND i.kind = 'file' WHERE l.member_id = ? LIMIT 300", me),
    ),
    rows<{ id: string; sec: number; opened: number; at: string }>(c.events, "SELECT file_id AS id, sec, opened, at FROM channel_seen WHERE member_id = ? ORDER BY at DESC LIMIT 1000", me).catch(() => []),
  ]);
  return [
    ...likes.map((x) => ({ id: x.id, at: Date.parse(x.at), liked: true })), ...saves.map((x) => ({ id: x.id, at: Date.parse(x.at), saved: true })),
    ...seen.map((x) => ({ id: x.id, at: Date.parse(x.at), sec: x.sec, opened: x.opened > 0 })),
  ];
}
async function cards(c: Ctx, ids: readonly string[]): Promise<ChannelCard[]> {
  const list = new Map((await filesOf(c, ids)).map((r) => [r.id, r]));
  const eyes = await eyesOf(c, [...list.values()]);
  const show = ids.flatMap((id) => (list.has(id) && eyes.listed(list.get(id)!) ? [list.get(id)!] : []));
  if (!show.length) return [];
  const of = JSON.stringify(show.map((r) => r.id));
  const [[nums, liked, hls], who] = await Promise.all([
    many<[{ id: string; likes: number; views: number; comments: number }, { id: string }, { id: string; hls: string }]>(
      c.db,
      st(c.db, "SELECT target_id AS id, likes + guest_likes AS likes, views, comments FROM counts WHERE kind = 'file' AND target_id IN (SELECT value FROM json_each(?))", of),
      st(c.db, "SELECT target_id AS id FROM likes WHERE kind = 'file' AND member_id = ? AND target_id IN (SELECT value FROM json_each(?))", c.viewer?.id ?? "", of),
      st(c.db, "SELECT id, hls FROM media WHERE hls IS NOT NULL AND id IN (SELECT value FROM json_each(?))", JSON.stringify(show.flatMap((r) => (r.kind === "ganjing" ? [`gj:${refOf(r)}`] : [])))),
    ),
    peersOf(c, [...new Set(show.map((r) => r.owner_id))]),
  ]);
  const [n, mine, gj] = [new Map(nums.map((x) => [x.id, x])), new Set(liked.map((x) => x.id)), new Map(hls.map((x) => [x.id, x.hls]))];
  return Promise.all(show.map(async (r): Promise<ChannelCard> => {
    const lock = lockText(c, eyes, r);
    if (lock) return { id: r.id, name: r.name, kind: r.kind, image: null, lock, width: 0, height: 0, seconds: r.seconds, who: who.get(r.owner_id)!, views: 0, likes: 0, liked: false, comments: 0, code: "", at: r.created_at };
    const [ref, image, file] = await Promise.all([refOf(r), thumbOf(c.env, r), r.kind === "video" ? rawUrl(c.env, r.file_key) : null]);
    const play = file ?? gj.get(`gj:${ref}`);
    const k = n.get(r.id);
    return {
      id: r.id, name: r.name, kind: r.kind, image, ...(play ? { play } : {}), ...(ref ? { ref } : {}), ...(r.url && !r.file_key && !ref ? { link: r.url } : {}), width: r.width, height: r.height, seconds: r.seconds,
      who: who.get(r.owner_id)!, views: k?.views ?? 0, likes: k?.likes ?? 0, liked: mine.has(r.id), comments: k?.comments ?? 0, code: r.code, at: r.created_at,
    };
  }));
}

/** POST /channel/events { events: [{ id, kind: show|dwell|open, sec? }] }：看了什麼、停幾秒（只有登入的人才記，推薦用）。 */
export async function takeEvents(c: Ctx): Promise<{ ok: true }> {
  const list = (await c.body<{ events?: unknown }>()).events;
  const by = new Map<string, { sec: number; open: number }>();
  for (const e of (Array.isArray(list) ? list : []).slice(0, 100) as Partial<ChannelEvent>[]) {
    if (typeof e?.id !== "string" || !/^[\w-]{1,64}$/.test(e.id) || !["show", "dwell", "open"].includes(e.kind!)) continue;
    const x = by.get(e.id) ?? { sec: 0, open: 0 };
    by.set(e.id, { sec: Math.max(x.sec, e.kind === "dwell" ? Math.min(3600, Math.max(0, Number(e.sec) || 0)) : 0), open: x.open || (e.kind === "open" ? 1 : 0) });
  }
  const me = c.viewer?.id;
  if (me && by.size)
    c.after(
      write(c.events, [st(
        c.events,
        `INSERT INTO channel_seen (member_id, file_id, sec, opened, at) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?2 FROM json_each(?3) WHERE true
         ON CONFLICT(member_id, file_id) DO UPDATE SET sec = MAX(sec, excluded.sec), opened = MAX(opened, excluded.opened), at = excluded.at`,
        me, c.now, JSON.stringify([...by].map(([id, x]) => [id, x.sec, x.open])),
      )]),
      "頻道看過什麼",
    );
  return { ok: true };
}

/** GET /channel/of/:member：我訂閱了沒、有幾位訂閱、最新訂閱的五位長什麼樣子。 */
export async function channelOf(c: Ctx): Promise<ChannelFollow> {
  const id = await memberIn(c, c.params["member"]!);
  const [{ follow }, last] = await Promise.all([
    followOf(c, c.viewer?.id ?? null, "channel", id),
    rows<{ m: string }>(c.db, "SELECT member_id AS m FROM follows WHERE kind = 'channel' AND target_id = ? ORDER BY at DESC LIMIT 5", id),
  ]);
  const who = await peersOf(c, last.map((x) => x.m));
  return { ...follow, faces: last.map((x) => who.get(x.m)!).filter((x) => !x.gone) };
}
