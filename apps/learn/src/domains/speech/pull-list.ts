/**
 * 先拿哪一支的聲音，和每一支試到第幾次（yt_pulls）。
 *
 * 要拿的＝課程教材用到的 YouTube 影片（回收桶不算），加上會員自己的檔案裡等著轉文字的；已經有聲音的不算。
 * 太短的（設定 aheadMin，預設不到一小時）先暫停：只有人按過「優先轉」「再試」、會員自己的檔案才拿。
 * 順序（改順序只改 rankOf）：
 *   1. 有人在等的：剛按了「再試」、按了「優先轉」的（後按的先）、會員自己的檔案（先排的先）
 *   2. 新上架的教材先（杜杜龍 2027-01-02）；舊網站搬來的沒有上架時間，排在後面、照課程日期新的先；還沒上架的課排最後
 *   3. 一樣新的，放在大家清單裡、最近兩個星期常被看的先（清單數加上觀看次數）
 * 目錄和已經有的聲音都在記憶體裡；清單、觀看次數真的要去拿的那一次才讀，不是每十分鐘都讀。
 */
import { type YtPull, addDays, sayError, twDay, whenText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { enqueue } from "../../kernel/jobs.ts";
import type { Lesson } from "../catalog/types.ts";
import { lessonsBySrc } from "./src.ts";
import { soundFiles } from "./youtube.ts";

export type Pull = { video: string; state: "wait" | "bad"; tries: number; first: number; wake_at: string; held_until: string; stage: string; note: string; at: string };
const now = (ms = 0): string => new Date(Date.now() + ms).toISOString();
/** 一件背景工作最多活十五分鐘：超過還占著，就是中途被關掉了，別人可以接手。 */
const HOLD = 16 * 60_000;
/** 沒拿到，隔多久再試：一小時、一天、三天；對方的問題最多試四次，影片自己的問題（私人、已刪除、太長）最多兩次。 */
const GAPS = [3600_000, 86_400_000, 3 * 86_400_000] as const;
const TRIES = 4;
const TRIES_VIDEO = 2;

export const pullsNow = async (b: Base): Promise<Map<string, Pull>> => new Map((await rows<Pull>(b.db, "SELECT * FROM yt_pulls")).map((p) => [p.video, p]));
export const pullOf = (b: Base, video: string): Promise<Pull | null> => row<Pull>(b.db, "SELECT * FROM yt_pulls WHERE video = ?", video);
export const isHeld = (p: Pull | undefined): boolean => !!p && p.held_until > now();
/** 占住這一支：同一支影片同一時間只有一個人在拿。press＝人按的（測試），不管是不是還在等下一次。 */
export const grab = async (b: Base, video: string, press = false): Promise<boolean> =>
  !!(await row(
    b.db,
    `INSERT INTO yt_pulls (video, held_until, at) VALUES (?1, ?3, ?2)
     ON CONFLICT(video) DO UPDATE SET held_until = excluded.held_until, stage = '', at = excluded.at WHERE yt_pulls.held_until < ?2${press ? "" : " AND yt_pulls.state = 'wait' AND yt_pulls.wake_at <= ?2"} RETURNING video`,
    video, now(), now(HOLD),
  ));
export const stage = (b: Base, video: string, text: string): Promise<number> => run(b.db, "UPDATE yt_pulls SET stage = ?2 WHERE video = ?1", video, text);
/** 放開，不算失敗。sec＝這一支幾秒後才能再試（服務在休息）。從來沒失敗過的就不用留著。 */
export async function letGo(b: Base, video: string, sec = 0): Promise<void> {
  await write(b.db, [
    st(b.db, "UPDATE yt_pulls SET held_until = '', stage = '', wake_at = CASE ?2 WHEN '' THEN wake_at ELSE ?2 END WHERE video = ?1", video, sec ? now(sec * 1000) : ""),
    !sec && st(b.db, "DELETE FROM yt_pulls WHERE video = ? AND state = 'wait' AND tries = 0 AND first = 0", video),
  ]);
}
/** 這次沒拿到：排下一次，或試滿了標成拿不到。試滿了，等著它轉文字的那一份也一起寫明原因，不要一直掛著。回是不是試滿了。 */
export async function missed(b: Base, video: string, why: string, blamed: boolean): Promise<boolean> {
  const p = await row<Pull>(
    b.db,
    `UPDATE yt_pulls SET tries = tries + 1, state = CASE WHEN tries + 1 >= ?2 THEN 'bad' ELSE 'wait' END, first = 0, held_until = '', stage = '', note = ?3, at = ?4,
       wake_at = CASE tries WHEN 0 THEN ?5 WHEN 1 THEN ?6 ELSE ?7 END WHERE video = ?1 RETURNING *`,
    video, blamed ? TRIES_VIDEO : TRIES, why.slice(0, 300), now(), now(GAPS[0]), now(GAPS[1]), now(GAPS[2]),
  );
  if (p?.state !== "bad") return false;
  await failWaiting(b, [video]);
  return true;
}
/** 這幾支標成拿不到的：在等它的聲音的逐字稿改成「沒做成」。 */
export const failWaiting = (b: Base, videos: readonly string[]): Promise<number> =>
  run(
    b.db,
    `UPDATE transcripts SET state = 'failed', stage = '', held_until = '', wake_at = '', updated_at = ?2, note = '拿不到這支影片的聲音：' || (SELECT p.note FROM yt_pulls p WHERE p.video = substr(transcripts.src, 4))
     WHERE state IN ('queued', 'wait', 'work') AND audio_key IS NULL AND src IN (SELECT 'yt:' || value FROM json_each(?1))
     AND EXISTS (SELECT 1 FROM yt_pulls p WHERE p.video = substr(transcripts.src, 4) AND p.state = 'bad') AND NOT EXISTS (SELECT 1 FROM yt_audio y WHERE y.video = substr(transcripts.src, 4))`,
    JSON.stringify(videos), now(),
  );
/** 人按了「再試」：次數重新算、排最前面。正在拿的不動。before＝只有這個時間以前沒拿到的才算（會員一直按，不會一直用掉次數）。 */
export const pullAgain = (b: Base, videos: readonly string[], before = "9"): Promise<number> =>
  run(b.db, "UPDATE yt_pulls SET state = 'wait', tries = 0, first = 1, wake_at = '', note = '' WHERE held_until < ?2 AND at < ?3 AND video IN (SELECT value FROM json_each(?1))", JSON.stringify(videos), now(), before);
/** 叫醒「先把聲音拿好」；已經在排隊、正在做就不會重複。 */
export const wakeSound = (b: Base): Promise<void> => enqueue(b, { kind: "speech.sound", key: "speech.sound" });

/** 這支影片太短，先不自動拿；長度不知道的也一樣。 */
const tooShort = (lessons: readonly Lesson[], min: number): boolean => min > 0 && Math.max(0, ...lessons.map((l) => l.media?.seconds ?? 0)) < min * 60;
/** 太短、又沒有人在等的：暫停中。r＝它的逐字稿排到哪裡。 */
export const isPaused = (lessons: readonly Lesson[], min: number, p: Pull | null | undefined, r: { prio: number; lane: string } | null | undefined): boolean =>
  tooShort(lessons, min) && !p?.first && !(r?.prio ?? 0) && r?.lane !== "file";

/** 等聲音的時候跟人說什麼。paused＝太短、先暫停的，要說的那一句。 */
export function pullSay(p: Pull | null | undefined, paused = ""): string {
  if (paused && !isHeld(p ?? undefined) && p?.state !== "bad") return paused;
  if (!p) return "排隊等著拿影片的聲音，拿到就會自動開始轉";
  if (isHeld(p)) return p.stage || "正在拿影片的聲音";
  const why = sayError(p.note);
  if (p.state === "bad") return `拿不到聲音：${why}`;
  return p.tries ? `剛剛沒拿到聲音（${why}），${whenText(p.wake_at)} 以後自動再試` : "排隊等著拿影片的聲音，拿到就會自動開始轉";
}

type Open = { src: string; lane: "batch" | "file"; prio: number; created_at: string };
export type Want = { video: string; /** 有人在等：不算在「先拿好」一天的次數裡，關掉「先拿好」也會拿。 */ asked: boolean };
type Item = Want & { open: Open | undefined; pull: Pull | undefined; lessons: readonly Lesson[] };
/** 現在可以去拿的（還沒排順序）。 */
export async function missing(b: Base): Promise<Item[]> {
  const [cat, sounds, pulls, { aheadMin }, open] = await Promise.all([
    b.catalog(), soundFiles(b), pullsNow(b), b.settings("ytAudio"),
    rows<Open>(b.db, "SELECT src, lane, prio, created_at FROM transcripts WHERE state IN ('queued', 'work', 'wait') AND src LIKE 'yt:%'"),
  ]);
  const [by, waiting, at] = [lessonsBySrc(cat), new Map(open.map((r) => [r.src, r])), now()];
  const all = new Set([...[...by.keys()].filter((src) => src.startsWith("yt:")), ...waiting.keys()]);
  return [...all].flatMap((src): Item[] => {
    const video = src.slice(3);
    const p = pulls.get(video);
    if (sounds.has(video) || (p && (p.state === "bad" || p.wake_at > at || p.held_until > at))) return [];
    const r = waiting.get(src);
    const lessons = by.get(src) ?? [];
    if (isPaused(lessons, aheadMin, p, r)) return [];
    return [{ video, asked: !!p?.first || (r?.prio ?? 0) > 0 || r?.lane === "file", open: r, pull: p, lessons }];
  });
}
/** 這些影片有多少人放在清單裡、最近兩個星期看了幾次。查不到就當成沒有，不影響去拿。 */
async function heatOf(b: Base): Promise<(l: Lesson) => number> {
  const from = addDays(twDay(Date.now()), -13);
  const [lists, views, reels] = await Promise.all([
    rows<{ kind: string; ref: string; n: number }>(b.db, "SELECT kind, ref, COUNT(*) AS n FROM list_items WHERE kind IN ('lesson', 'course') GROUP BY kind, ref"),
    // 加號：照日期找（只讀這兩個星期），不要照頁面種類把以前的全部讀一遍。
    rows<{ id: string; n: number }>(b.events, "SELECT target_id AS id, SUM(n) AS n FROM views WHERE day >= ? AND +page = 'lesson' GROUP BY 1", from),
    rows<{ id: string; n: number }>(b.events, "SELECT reel AS id, SUM(views) AS n FROM reel_days WHERE day >= ? GROUP BY 1", from),
  ]).catch(() => [[], [], []] as [{ kind: string; ref: string; n: number }[], { id: string; n: number }[], { id: string; n: number }[]]);
  const n = new Map<string, number>();
  const add = (key: string, x: number): void => void n.set(key, (n.get(key) ?? 0) + x);
  for (const x of lists) add(`${x.kind}:${x.ref}`, x.n);
  for (const x of [...views, ...reels]) add(`lesson:${x.id}`, x.n);
  return (l) => (n.get(`lesson:${l.id}`) ?? 0) + (n.get(`course:${l.course.id}`) ?? 0);
}
/** 排好順序，最先拿的在最前面。 */
export async function sorted(b: Base, list: readonly Item[]): Promise<Want[]> {
  if (list.length < 2) return [...list];
  const heat = await heatOf(b);
  const dated = (x: Item): string => x.lessons.reduce((max, { course: k }) => (k.status === "published" ? [max, k.starts ?? k.createdAt].sort()[1]! : max), "");
  /** 最近一次上架的時間；還沒上架的課不算。 */
  const added = (x: Item): string => x.lessons.reduce((max, l) => (l.course.status === "published" && l.made > max ? l.made : max), "");
  /** 數字大的先；一樣才比下一個。 */
  const rankOf = (x: Item): (number | string)[] => [
    x.pull?.first ?? 0, x.open?.prio ?? 0, x.open?.lane === "file" ? 1 : 0, x.open?.lane === "file" ? -Date.parse(x.open.created_at) : 0,
    added(x), dated(x), x.lessons.reduce((s, l) => s + heat(l), 0), x.video,
  ];
  const ranks = new Map(list.map((x) => [x, rankOf(x)]));
  return [...list].sort((a, z) => {
    const [m, n] = [ranks.get(a)!, ranks.get(z)!];
    const i = m.findIndex((v, k) => v !== n[k]);
    return i < 0 ? 0 : m[i]! < n[i]! ? 1 : -1;
  });
}
/** 教材用到的影片：幾支有聲音了、幾支等一下會自己再試、幾支試滿了。 */
export async function pullCount(b: Base): Promise<Pick<YtPull, "have" | "all" | "later" | "bad" | "paused" | "min"> & { pulls: Map<string, Pull>; gone: Pull[] }> {
  const [cat, sounds, pulls, { aheadMin: min }, asked] = await Promise.all([
    b.catalog(), soundFiles(b), pullsNow(b), b.settings("ytAudio"),
    rows<{ src: string; prio: number; lane: string }>(b.db, "SELECT src, prio, lane FROM transcripts WHERE state IN ('queued', 'work', 'wait') AND src LIKE 'yt:%'"),
  ]);
  const [by, waiting] = [lessonsBySrc(cat), new Map(asked.map((r) => [r.src, r]))];
  const off = (video: string): boolean => isPaused(by.get(`yt:${video}`) ?? [], min, pulls.get(video), waiting.get(`yt:${video}`));
  const videos = [...by.keys()].flatMap((src) => (src.startsWith("yt:") ? [src.slice(3)] : []));
  const left = [...pulls.values()].filter((p) => !sounds.has(p.video) && by.has(`yt:${p.video}`));
  const gone = left.filter((p) => p.state === "bad").sort((a, z) => z.at.localeCompare(a.at));
  return { have: videos.filter((v) => sounds.has(v)).length, all: videos.length, later: left.filter((p) => p.state === "wait" && p.tries > 0 && !isHeld(p) && !off(p.video)).length, bad: gone.length,
    paused: videos.filter((v) => !sounds.has(v) && pulls.get(v)?.state !== "bad" && !isHeld(pulls.get(v)) && off(v)).length, min, pulls, gone };
}
