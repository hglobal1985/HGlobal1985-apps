/**
 * 轉好以後請 Claude 校一次聽錯的字（自動做，不用按）。只校課程教材的；會員自己的檔案不送。
 * 一次八分鐘，只收「有改的句子」，每一句的時間不動；人改過的不碰，剛聽寫出來的樣子一直留著。
 * Claude 沒開、這個月校稿的錢到上限就停，不會改用別的 AI（別的校不好）。
 */
import type { SpeechWord } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { Hold, type Job, type JobOut } from "../../kernel/jobs.ts";
import { traditional } from "../../kernel/trad.ts";
import { callClaude, claudeOn, spendMonth } from "../ai/claude.ts";
import { AiStopped } from "../ai/gate.ts";
import type { Lesson } from "../catalog/types.ts";
import { spread } from "./after.ts";
import { whyOf } from "./audio.ts";
import type { Cut } from "./cut.ts";
import { siteWords } from "./glossary.ts";
import { POLISH_SYSTEM, parseFixes } from "./polish-text.ts";
import { lessonsBySrc } from "./src.ts";

/** 一次交給 Claude 幾分鐘、同時校幾支、失敗幾次就隔天再試。 */
const MANY = 8;
const AT_ONCE = 3;
const TRIES = 3;
const HOLD = 4 * 60_000;
const soon = (ms = 0): string => new Date(Date.now() + ms).toISOString();

export const polishSpent = async (b: Base): Promise<number> => (await row<{ n: number }>(b.db, "SELECT polish_micro AS n FROM ai_spend WHERE month = ?", spendMonth(b)))?.n ?? 0;
/** 現在為什麼不校；空白＝可以校。 */
export async function polishStop(b: Base): Promise<string> {
  const set = await b.settings("speech");
  if (!set.polish) return "自動校稿關著";
  if (!(await claudeOn(b))) return "Claude 現在沒有在用，換回 Claude 以後會自動接著校";
  return (await polishSpent(b)) >= set.polishUsd * 1e6 ? `這個月校稿已經用到 ${set.polishUsd} 美元，下個月自動接著校` : "";
}

type Got = { src: string; polish_tries: number };
/** 還有沒校過的分鐘、整支都轉好的，最近做好的先。 */
const claim = (b: Base): Promise<Got | null> =>
  row<Got>(
    b.db,
    `UPDATE transcripts SET polish_until = ?2 WHERE src = (SELECT t.src FROM (SELECT DISTINCT src FROM transcript_parts WHERE polished_at IS NULL AND edited_at IS NULL) p JOIN transcripts t ON t.src = p.src
       WHERE t.state = 'done' AND t.polish_until < ?1 ORDER BY t.done_at DESC LIMIT 1) RETURNING src, polish_tries`,
    soon(), soon(HOLD),
  );
/** 課名、標題、講者：最常聽錯的就是這些字。 */
const topicOf = (using: readonly Lesson[]): string => [...new Set(using.slice(0, 30).flatMap((l) => [l.course.title, l.title, ...l.people.map((p) => `講者：${p.person.name}`)]).filter(Boolean))].join("\n").slice(0, 1500);
const termsOf = (words: readonly SpeechWord[]): string => words.slice(0, 200).map((w) => (w.wrongs.length ? `${w.term}（常聽錯成：${w.wrongs.join("、")}）` : w.term)).join("\n");

/** 校下一批；沒有要校的回 false。 */
async function batch(j: Job, src: string, topic: string): Promise<boolean> {
  const parts = await rows<{ part: number; j: string }>(j.db, "SELECT part, lines_json AS j FROM transcript_parts WHERE src = ? AND polished_at IS NULL AND edited_at IS NULL ORDER BY part LIMIT ?", src, MANY);
  if (!parts.length) return false;
  const [trad, words] = await Promise.all([traditional(), siteWords(j)]);
  const cuts = parts.map((p) => parse<Cut[]>(p.j, []));
  const lines = cuts.flatMap((c) => c.map((x) => trad(x[2]).replace(/\s*\n+\s*/g, " ")));
  let micro = 0;
  const fixes = lines.some((l) => l.length > 1)
    ? parseFixes(
        await callClaude(j, {
          system: POLISH_SYSTEM, maxTokens: 6000, spent: (n) => void (micro += n),
          prompt: `<topic>\n${topic}\n</topic>\n<terms>\n${termsOf(words)}\n</terms>\n<lines>\n${lines.map((l, i) => `${i + 1}|${l}`).join("\n")}\n</lines>`,
        }).finally(async () => {
          // 沒校成也花了錢，一樣要記。
          if (micro) await write(j.db, [st(j.db, "UPDATE ai_spend SET polish_micro = polish_micro + ? WHERE month = ?", micro, spendMonth(j)), st(j.db, "UPDATE transcripts SET polish_micro = polish_micro + ? WHERE src = ?", micro, src)]);
        }),
        lines,
      )
    : new Map<number, string>();
  let k = 0;
  const list: Stmt[] = parts.map((p, i) => {
    const old = cuts[i]!;
    const next = old.flatMap(([a, z]): Cut[] => {
      const t = fixes.get(k) ?? lines[k]!;
      k++;
      return t ? [[a, z, t]] : [];
    });
    const same = next.length === old.length && next.every((x, n) => x[2] === old[n]![2]);
    // 這中間有人改過、重做過：不蓋掉，下一輪再看。
    const still = "WHERE src = ? AND part = ? AND lines_json = ? AND edited_at IS NULL";
    return same
      ? st(j.db, `UPDATE transcript_parts SET polished_at = ? ${still}`, soon(), src, p.part, p.j)
      : st(j.db, `UPDATE transcript_parts SET raw_json = COALESCE(raw_json, lines_json), lines_json = ?, polished_at = ?, find_id = 0 ${still}`, JSON.stringify(next), soon(), src, p.part, p.j);
  });
  list.push(st(j.db, "UPDATE transcripts SET polish_until = ?, polish_tries = 0 WHERE src = ?", soon(HOLD), src));
  await write(j.db, list);
  return true;
}

export async function runPolish(j: Job): Promise<JobOut> {
  let [n, halt] = [0, ""];
  const free = (src: string, until = "", tries = 0): Promise<number> => run(j.db, "UPDATE transcripts SET polish_until = ?, polish_tries = ? WHERE src = ?", until, tries, src);
  const work = async (): Promise<void> => {
    while (!halt && j.left() > 120_000) {
      await j.guard();
      halt ||= await polishStop(j);
      const r = halt ? null : await claim(j);
      if (!r) return;
      const using = lessonsBySrc(await j.catalog()).get(r.src) ?? [];
      try {
        if (!using.length) await skipPolish(j, r.src);
        else {
          const topic = topicOf(using);
          let more = true;
          while (more && !halt && j.left() > 90_000) {
            await j.guard();
            halt ||= await polishStop(j);
            if (!halt) more = await batch(j, r.src, topic);
          }
          if (more) {
            await free(r.src);
            continue;
          }
        }
        await free(r.src);
        await spread(j, r.src);
        n++;
      } catch (e) {
        if (e instanceof Hold || e instanceof AiStopped) {
          await free(r.src);
          if (e instanceof Hold) throw e;
          halt = e.message;
          return;
        }
        const tries = r.polish_tries + 1;
        console.error("逐字稿校稿沒有成功：", whyOf(e));
        // 一直不行就先用沒校過的，明天再試。
        if (tries >= TRIES) await spread(j, r.src);
        await free(r.src, soon(tries >= TRIES ? 86_400_000 : 600_000), tries >= TRIES ? 0 : tries);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  // 先不校了：還在等校稿的關鍵字、重點，由每十分鐘那一輪（tickSpeech）去做。
  if (halt) return { note: `校好 ${n} 支；${halt}` };
  return (await roughLeft(j)) ? { again: 20, note: `校好 ${n} 支，接著校` } : { note: `校好 ${n} 支` };
}
/** 還有沒有可以馬上校的。 */
export const roughLeft = async (b: Base): Promise<boolean> =>
  !!(await row(b.db, "SELECT t.src FROM (SELECT DISTINCT src FROM transcript_parts WHERE polished_at IS NULL AND edited_at IS NULL) p JOIN transcripts t ON t.src = p.src WHERE t.state = 'done' AND t.polish_until < ? LIMIT 1", soon()));
/** 這一支不用校（只有會員自己的檔案在用）。 */
export const skipPolish = (b: Base, src: string): Promise<number> => run(b.db, "UPDATE transcript_parts SET polished_at = '-' WHERE src = ? AND polished_at IS NULL AND edited_at IS NULL", src);
/** 請 Claude 再校一次：從剛聽寫出來的樣子重新校；人改過的不動。 */
export const polishAgain = (b: Base, src: string): Promise<number[]> =>
  write(b.db, [
    st(b.db, "UPDATE transcript_parts SET lines_json = COALESCE(raw_json, lines_json), raw_json = NULL, polished_at = NULL, find_id = 0 WHERE src = ? AND edited_at IS NULL", src),
    st(b.db, "UPDATE transcripts SET polish_until = '', polish_tries = 0 WHERE src = ?", src),
  ]);
