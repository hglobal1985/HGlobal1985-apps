/** 問 AI 的測試共用：一份假的逐字稿、一個照逐字稿回答的假 AI。 */
import type { speechWorld } from "./speech-world.ts";

export type World = Awaited<ReturnType<typeof speechWorld>>;
export const NIGHT = ["今天要跟大家分享忙碌的時候怎麼安排時間", "我每天固定留三十分鐘給最重要的一件事，先做完再看手機", "被拒絕的時候，我會先謝謝他的時間，然後約下一次見面的日子", "新人第一步就是列名單，把認識的人都寫下來，至少寫一百個"];
/** 直接放一份轉好的逐字稿：每一分鐘四句，內容是那一分鐘的第幾句輪流講。 */
export async function talk(w: World, lesson: string, parts: number, say: readonly string[] = NIGHT): Promise<void> {
  const src = w.one<{ m: string }>("SELECT media_id AS m FROM lessons WHERE id = ?", lesson).m;
  w.env.DB.raw.prepare("INSERT OR REPLACE INTO transcripts (src, state, lane, parts, have_json, created_at, updated_at) VALUES (?, 'done', 'batch', ?, ?, ?, ?)").run(src, parts, JSON.stringify([[0, parts - 1]]), "2026-12-01", "2026-12-01");
  const put = w.env.DB.raw.prepare("INSERT OR REPLACE INTO transcript_parts (src, part, lines_json) VALUES (?, ?, ?)");
  for (let p = 0; p < parts; p++) put.run(src, p, JSON.stringify([[2, 12, say[p % say.length]], [20, 30, `這是第${p}分鐘接著講的一般內容`]]));
  w.env.DB.raw.exec("INSERT INTO versions (k, n) VALUES ('speech', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1");
}
/** AI 讀到的內容裡，哪一段講到這句話：回答時就標那一段。 */
export const numberOf = (input: { messages: { content: string }[] }, words: string): string => /\[(\d+)\]/.exec(input.messages.at(-1)!.content.split("\n").find((x) => x.includes(words)) ?? "")?.[1] ?? "999";
export const answer = (input: { messages: { content: string }[] }): string =>
  `先列名單，把認識的人都寫下來，至少寫一百個 [${numberOf(input, "列名單")}]。\n\n被拒絕的時候先謝謝他的時間。[${numberOf(input, "謝謝他的時間")}]\n\n你想先約誰呢？\n接著問：名单要怎么排`;
