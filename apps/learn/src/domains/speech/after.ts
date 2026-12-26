/** 逐字稿有新的文字以後，還要去做的事。 */
import type { Base } from "../../kernel/base.ts";
import { run } from "../../kernel/db.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { lessonsBySrc } from "./src.ts";

/** 放進搜尋、關鍵字重新讀一次、雲端檔案寫重點。 */
export async function spread(b: Base, src: string): Promise<void> {
  const plays = [...new Set((lessonsBySrc(await b.catalog()).get(src) ?? []).map((l) => l.play))];
  for (const play of plays) await enqueue(b, { kind: "words.play", key: `words:${play}`, payload: { play } });
  await enqueue(b, { kind: "speech.find", key: "speech.find" });
  await enqueue(b, { kind: "speech.sum", key: `speech.sum:${src}`, payload: { src } });
  await run(b.db, "UPDATE transcripts SET told = 1 WHERE src = ?", src);
}
