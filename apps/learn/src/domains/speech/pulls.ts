/**
 * 先把 YouTube 的聲音拿好（工作 speech.sound）：和「聲音轉文字」是兩條線，各自排隊、各自叫醒、可以同時跑。
 * - 不看 AI 額度、不看「整批轉文字」的開關；只看「YouTube 聲音」自己的開關、服務的點數、用量保全。
 * - 全站只有這裡會去拿（後台按「測試」也先占住同一支）；拿到以後轉文字、聽課模式馬上用得到。
 * - 每十分鐘的排程 speech.sound 看一次能不能拿、有沒有要拿的，有才叫醒工作。點數用完就結束，等排程下次再叫醒。
 * 先拿哪一支、試幾次才算了，看 pull-list.ts；一款一款怎麼拿，看 youtube.ts。
 */
import { type YtBad, type YtPull, type YtWayState, sayError } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { pausedBy } from "../../kernel/guard.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { hasRoom } from "../ai/gate.ts";
import { type Want, grab, isHeld, letGo, missed, missing, pullAgain, pullCount, sorted, stage, wakeSound } from "./pull-list.ts";
import { lessonsBySrc } from "./src.ts";
import { batchShare, readyAt, wakeSpeech } from "./work.ts";
import { leftNow, oneCost, resting, usable, waysNow } from "./yt-ways.ts";
import { fetchSound, keepStop, keptAudio } from "./youtube.ts";

/** 剩不到這麼久就不接新的一支：讓下一輪從頭開始，長影片才有完整的時間。 */
const ENOUGH = 11 * 60_000;
const OFF = "「自動取得 YouTube 的聲音」關著";
const LATE = "「先把聲音拿好」關著，輪到要轉文字的那一支才會去拿";
const DAILY = "今天「先拿好」的點數用完了，明天自動接著拿；有人在等的照樣會拿";

type Door = { ways: YtWayState[]; /** 現在完全不能拿的原因。 */ stop: string; /** 只拿有人在等的，為什麼。 */ only: string; /** 「先拿好」今天還剩幾點。 */ left: number };
async function doorNow(b: Base): Promise<Door> {
  const [set, ways, box] = await Promise.all([b.settings("ytAudio"), waysNow(b), keepStop(b)]);
  const left = !set.aheadDay ? Infinity : Math.max(0, set.aheadDay - ways.reduce((n, w) => n + w.today, 0));
  return { ways, stop: set.on ? (box ? `存成「M4A 48」要用轉檔主機，${box}` : (resting(ways)?.why ?? "")) : OFF, only: !set.ahead ? LATE : left ? "" : DAILY, left: set.ahead ? left : 0 };
}
/** 現在可以拿的，照順序。 */
async function nextUp(b: Base, door: Door): Promise<Want[]> {
  const all = await missing(b);
  if (!door.only) return sorted(b, all);
  const asked = all.filter((x) => x.asked);
  if (door.only !== LATE) return sorted(b, asked);
  // 關掉「先拿好」：整批的要等 AI 有額度、手上又沒有拿好的可以轉了，才去拿下一支。
  const set = await b.settings("speech");
  const turn = set.on && (await readyAt(b, "batch")) === null && (await hasRoom(b, batchShare(set))) ? (await sorted(b, all.filter((x) => !x.asked && x.open))).slice(0, 1) : [];
  return [...(await sorted(b, asked)), ...turn];
}

export async function runSound(j: Job): Promise<JobOut> {
  let n = 0;
  const said = (why: string): string => (n ? `拿到 ${n} 支；${why}` : why);
  let [list, by]: [Want[], string | null] = [[], null];
  for (;;) {
    await j.guard();
    const door = await doorNow(j);
    if (door.stop) return { note: said(door.stop) };
    // 順序一輪算一次；中途關掉「先拿好」、或今天的點數剛好用完，就重新挑。
    if (by !== door.only) [list, by] = [await nextUp(j, door), door.only];
    const next = list.shift();
    if (!next) return { note: said(door.only || "目前沒有要拿的") };
    if (!(await grab(j, next.video))) continue;
    if (await pull(j, next.video)) n++;
    if (j.left() < ENOUGH) return { again: 1, note: said("接著拿") };
  }
}
/** 拿一支；已經占住了。 */
async function pull(j: Job, video: string): Promise<boolean> {
  try {
    // 占住以前別人剛好拿到了：直接用，不要再拿一次。
    if (await keptAudio(j, video)) {
      await letGo(j, video);
      return false;
    }
    const r = await fetchSound(j, video, async (text) => void (await stage(j, video, text)), Date.now() + j.left() - 20_000);
    if (r.got) {
      for (const { lane } of await rows<{ lane: "batch" | "file" }>(j.db, "SELECT lane FROM transcripts WHERE src = ? AND state = 'queued'", `yt:${video}`)) await wakeSpeech(j, lane);
      return true;
    }
    if (r.wait === null) await missed(j, video, r.why, r.blamed);
    else await letGo(j, video, r.wait);
    return false;
  } catch (e) {
    await letGo(j, video, 600);
    throw e;
  }
}
/** 每十分鐘：能拿、又有要拿的，才叫醒。 */
export async function tickSound(j: Job): Promise<{ note: string }> {
  const door = await doorNow(j);
  if (door.stop) return { note: door.stop };
  const n = (await missing(j)).filter((x) => !door.only || x.asked || (door.only === LATE && x.open)).length;
  if (n) await wakeSound(j);
  return { note: n ? `還有 ${n} 支沒有聲音，接著拿` : door.only || "目前沒有要拿的" };
}

/** 後台兩頁上面那一條：做到哪裡、為什麼停。 */
export async function pullBoard(b: Base): Promise<{ pull: YtPull; bad: YtBad[]; ways: YtWayState[] }> {
  const [door, n, cat, held] = await Promise.all([doorNow(b), pullCount(b), b.catalog(), pausedBy(b)]);
  const by = lessonsBySrc(cat);
  const nameOf = (video: string): string => by.get(`yt:${video}`)?.[0]?.title ?? "會員自己的檔案";
  const going = [...n.pulls.values()].filter(isHeld).sort((a, z) => z.at.localeCompare(a.at))[0];
  const set = await b.settings("ytAudio");
  const able = usable(door.ways);
  // 沒有在「先拿好」的時候不算還要多久：那時候一天幾支，要看有幾支輪到轉文字。
  const ahead = set.on && set.ahead;
  // 上限是點數，畫面說幾支。
  const one = await oneCost(b);
  const perDay = ahead ? Math.min(able.reduce((s, w) => s + w.dayCap, 0), set.aheadDay || Infinity) / one : 0;
  const left = ahead ? Math.floor(Math.min(able.reduce((s, w) => s + leftNow(w), 0), door.left) / one) : null;
  const rest = n.all - n.have - n.bad - n.paused;
  const pull: YtPull = {
    have: n.have, all: n.all, later: n.later, bad: n.bad, paused: n.paused, min: n.min,
    now: going ? { title: nameOf(going.video), stage: going.stage || "正在拿影片的聲音" } : null,
    left,
    perDay: Math.round(perDay * 10) / 10,
    days: rest > 0 && perDay > 0 ? Math.ceil(rest / perDay) : 0,
    held: held ? "用量保全正在暫停背景工作，恢復後會自動接著拿" : door.stop || (rest > 0 ? door.only : ""),
  };
  const bad = n.gone.map((p): YtBad => ({ video: p.video, title: nameOf(p.video), path: pathOf(by.get(`yt:${p.video}`)?.[0]), note: sayError(p.note), tries: p.tries, at: p.at }));
  return { pull, bad, ways: door.ways };
}
const pathOf = (l: { id: string; course: { path: string; nos: Map<string, number> } } | undefined): string => {
  const no = l?.course.nos.get(l.id);
  return l ? `${l.course.path}${no ? `?${no}` : ""}` : "";
};
/** POST /admin/yt-audio/again：拿不到的再試一次。video＝只有這一支；沒給＝全部拿不到的。 */
export async function retryPulls(c: Ctx): Promise<{ n: number }> {
  const { video } = await c.body<{ video?: unknown }>();
  const list = typeof video === "string" ? [video] : (await pullCount(c)).gone.map((p) => p.video);
  const n = await pullAgain(c, list);
  // 因為沒有聲音才沒做成的逐字稿，一起放回去排隊。
  await run(c.db, "UPDATE transcripts SET state = 'queued', tries = 0, note = '', wake_at = '', updated_at = ?2 WHERE state = 'failed' AND have_json = '[]' AND src IN (SELECT 'yt:' || value FROM json_each(?1)) AND NOT EXISTS (SELECT 1 FROM yt_audio y WHERE y.video = substr(transcripts.src, 4))", JSON.stringify(list), c.now);
  if (n) await wakeSound(c);
  await audit(c, "speech.sound", "speech", typeof video === "string" ? video : "", `${n} 支再拿一次聲音`).run();
  return { n };
}
/** 後台「測試」用：先占住這一支，免得背景剛好也在拿同一支，點數扣兩次。 */
export async function holding<T>(b: Base, video: string, work: () => Promise<T>): Promise<T | null> {
  if (!(await grab(b, video, true))) return null;
  try {
    return await work();
  } finally {
    // 拿到了，那一列已經不在；沒拿到就放開，次數照原本的算。
    if (await row(b.db, "SELECT 1 AS n FROM yt_pulls WHERE video = ?", video)) await letGo(b, video);
  }
}
