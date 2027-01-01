/** 逐字稿：聲音變成文字、字幕、改錯字、專有名詞、「影片裡講過這句話」（負責：4 編）。 */
import { rows, st, write } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { type Job, enqueue } from "../../kernel/jobs.ts";
import { holders } from "../../kernel/org.ts";
import { failedLately, retryFailed } from "./admin.ts";
import { spread } from "./after.ts";
import { fillFind, saidLines, tidyFind } from "./find.ts";
import { canDecide, moreLearn, runLearn, undoFix, waitingFixes, waitingList, waitingRows } from "./fixes.ts";
import { undoWord } from "./glossary.ts";
import { polishStop, roughLeft, runPolish } from "./polish.ts";
import { runSound, tickSound } from "./pulls.ts";
import { undoReader } from "./readers.ts";
import { routes } from "./routes.ts";
import { tickSmall } from "./small.ts";
import { moreSums, runSum } from "./sum.ts";
import { tables } from "./tables.ts";
import { runSpeech, tickSpeech } from "./work.ts";
import { runTest } from "./yt-admin.ts";
import { trouble, waysNow } from "./yt-ways.ts";

/** 每十分鐘：該轉的、該校的、該寫的有沒有漏掉的；沒事做的時候只讀幾筆。 */
async function tick(j: Job): Promise<{ note: string }> {
  const { note } = await tickSpeech(j);
  const why = await polishStop(j);
  if (!why && (await roughLeft(j))) await enqueue(j, { kind: "speech.polish", key: "speech.polish" });
  // 校好的、不用校的、現在不校稿的、等了一天還沒校到的：關鍵字、搜尋、重點都用現在的文字做。
  const ready = await rows<{ src: string }>(
    j.db,
    `SELECT src FROM transcripts t WHERE told = 0 AND state = 'done' AND updated_at < ?1
     AND (?2 <> '' OR done_at < ?3 OR NOT EXISTS (SELECT 1 FROM transcript_parts p WHERE p.src = t.src AND p.polished_at IS NULL)) LIMIT 20`,
    new Date(j.ms - 5 * 60_000).toISOString(), why, new Date(j.ms - 86_400_000).toISOString(),
  );
  for (const r of ready) await spread(j, r.src);
  if ((await rows(j.db, "SELECT 1 AS n FROM transcript_parts WHERE find_id = 0 LIMIT 1")).length) await enqueue(j, { kind: "speech.find", key: "speech.find" });
  await moreSums(j);
  await moreLearn(j);
  return { note };
}
/** 每天：取聲音的紀錄只留兩個月、沒採用的改錯字留半年。 */
async function sweep(j: Job): Promise<{ note: string }> {
  const out = await write(j.db, [
    st(j.db, "DELETE FROM transcript_files WHERE file_id NOT IN (SELECT id FROM locker_files)"),
    st(j.db, "DELETE FROM yt_audio_log WHERE at < ?", new Date(j.ms - 62 * 86_400_000).toISOString()),
    // 試滿了的留著，不然過兩個月又會自己去試。
    st(j.db, "DELETE FROM yt_pulls WHERE state = 'wait' AND held_until < ?1 AND at < ?2", new Date(j.ms).toISOString(), new Date(j.ms - 30 * 86_400_000).toISOString()),
    st(j.db, "DELETE FROM transcript_fixes WHERE state = 'no' AND created_at < ?", new Date(j.ms - 180 * 86_400_000).toISOString()),
  ]);
  return { note: `檔案 ${out[0] ?? 0}、紀錄 ${out[1] ?? 0}` };
}

export const speech: Domain = {
  name: "speech",
  tables,
  routes,
  jobs: {
    "speech.run": { label: "聲音轉文字", lane: "heavy", maxTries: 3, run: runSpeech },
    "speech.sound": { label: "先把 YouTube 的聲音拿好", lane: "heavy", maxTries: 3, minutes: 14, guard: true, run: runSound },
    "speech.polish": { label: "請 Claude 校稿", lane: "heavy", maxTries: 2, run: runPolish },
    "speech.find": { label: "把講過的話放進搜尋", lane: "heavy", maxTries: 3, minutes: 5, run: fillFind },
    "speech.sum": { label: "替雲端檔案寫重點", lane: "heavy", maxTries: 1, minutes: 5, guard: true, run: runSum },
    "speech.learn": { label: "從改過的錯字學新的詞", lane: "heavy", maxTries: 1, minutes: 5, guard: true, run: runLearn },
    "speech.yttest": { label: "測試取得 YouTube 聲音", lane: "heavy", maxTries: 1, minutes: 14, run: runTest },
  },
  crons: [
    { name: "speech.tick", label: "接著做還沒轉好的逐字稿", every: "10m", run: tick },
    { name: "speech.sound", label: "先把 YouTube 的聲音拿好", every: "10m", guard: true, run: tickSound },
    { name: "speech.small", label: "記下 Mac 壓好的 YouTube 聲音", every: "10m", run: tickSmall },
    { name: "speech.sweep", label: "整理逐字稿的紀錄", every: "daily@04:40", run: sweep },
    { name: "speech.find", label: "檢查「講過的話」的搜尋索引", every: "weekly@0-05:10", run: tidyFind },
  ],
  undos: { "speech.word": undoWord, "speech.fix": undoFix, "speech.reader": undoReader },
  todos: [
    {
      kind: "speechfix",
      label: "改錯字待審核",
      unit: "筆",
      icon: "ph-pencil-line",
      tint: "teal",
      mine: async (c) => {
        const n = canDecide(c) ? await waitingFixes(c) : 0;
        const items = n ? await waitingRows(c, 10) : [];
        return { n, items: items.map((x) => ({ id: `speechfix:${x.id}`, kind: "speechfix", title: x.title, lines: [`原本：${x.before.slice(0, 60)}`, `改成：${x.after.slice(0, 60) || "（拿掉）"}`], at: x.at, link: "/admin/fixes" })) };
      },
      waiting: async (b) => {
        const list = await waitingList(b, 2000);
        if (!list.length) return [];
        const to = await holders(b, ["super_admin"]);
        return list.map((x) => ({ ...x, to }));
      },
    },
  ],
  watches: [
    { kind: "speech", group: "error", label: "逐字稿沒做成", desc: "有影片轉文字試了幾次都沒有成功（影片拿不到、讀不出聲音）；可以到那一頁按重試", link: "/admin/speech?state=bad", gapH: 12, everyH: 6, title: (n) => `${n} 支影片的逐字稿沒做成`, run: failedLately, fix: { label: "全部再試一次", run: retryFailed } },
    { kind: "yt-audio", group: "quota", label: "取得 YouTube 聲音停下來了", desc: "取得聲音的服務還沒訂閱、金鑰失效，或對方一直有問題；點數用完會自己等到恢復，不會提醒", link: "/admin/yt-audio", gapH: 24, everyH: 3, title: () => "取得 YouTube 聲音停下來了", run: async (b) => trouble(await waysNow(b)) },
  ],
  seek: { lines: saidLines },
};
