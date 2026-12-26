/** 海報讀出來的字要整理成哪些欄位：後台改了欄位以後，可以把以前讀過的照新的重新整理一次（字不用重讀）。 */
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, write } from "../../kernel/db.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";
import { AiFailed, AiStopped } from "./gate.ts";
import { posterFields } from "./pictures.ts";

const OLD = "kind = 'poster' AND state = 'done' AND text <> ''";
/** 一次幾張；每天的免費額度最多用到幾成，剩下的留給大家問 AI。 */
const [BATCH, SHARE] = [8, 60];
export async function posterBoard(c: Ctx): Promise<{ n: number; busy: string | null }> {
  const [all, job] = await Promise.all([row<{ n: number }>(c.db, `SELECT COUNT(*) n FROM image_texts WHERE ${OLD}`), row<{ status: string; note: string }>(c.db, "SELECT status, note FROM jobs WHERE key = 'posters'")]);
  return { n: all?.n ?? 0, busy: job && (job.status === "wait" || job.status === "run") ? job.note || "排隊中" : null };
}
export async function postersAgain(c: Ctx): Promise<{ n: number; busy: string | null }> {
  await write(c.db, [audit(c, "ai.posters", "ai", "", "以前的海報照新的欄位重新整理")]);
  await enqueue(c, { kind: "ai.posters", key: "posters", payload: { after: "", done: 0 } });
  return posterBoard(c);
}
export async function sortPosters(j: Job, p: { after: string; done: number }): Promise<JobOut> {
  const list = await rows<{ image: string; text: string }>(j.db, `SELECT image, text FROM image_texts WHERE ${OLD} AND image > ? ORDER BY image LIMIT ?`, p.after, BATCH);
  let [after, done] = [p.after, p.done];
  try {
    for (const x of list) {
      if (j.left() < 45_000) break;
      const got = await posterFields(j, x.text, SHARE).catch((e: unknown) => {
        if (e instanceof AiFailed) return null; // 這一張先留舊的
        throw e;
      });
      if (got) await run(j.db, "UPDATE image_texts SET fields_json = ?, more = ? WHERE image = ?", got.fields.length ? JSON.stringify(got.fields) : null, got.more.slice(0, 2000), x.image);
      [after, done] = [x.image, done + 1];
    }
  } catch (e) {
    if (!(e instanceof AiStopped)) throw e;
    if (done > p.done) await write(j.db, [bump(j.db, "centers")]);
    await run(j.db, "UPDATE jobs SET payload_json = ? WHERE key = 'posters'", JSON.stringify({ after, done }));
    return { again: 3 * 3600, note: `整理了 ${done} 張；今天的額度先留給大家，晚一點接著做` };
  }
  if (!list.length) return { note: `整理好 ${done} 張` };
  await write(j.db, [bump(j.db, "centers")]);
  await run(j.db, "UPDATE jobs SET payload_json = ? WHERE key = 'posters'", JSON.stringify({ after, done }));
  return { again: 1, note: `整理了 ${done} 張` };
}
