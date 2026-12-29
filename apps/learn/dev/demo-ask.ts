/** 示範資料專用（正式站沒有）：大家問過的幾題、一份做好的重點卡，加上假 AI 會回的話。 */
import type { KeyPoint, QuizItem } from "../src/shared.ts";
import { iso } from "../src/shared.ts";
import { row, rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";

type Chat = { messages?: { content: unknown }[] };
/** 給 AI 讀的內容裡，講到這句話的那一段是幾號。 */
const numberOf = (text: string, words: string): number => Number(/\[(\d+)\]/.exec(text.split("\n").find((x) => x.includes(words)) ?? "")?.[1] ?? 1);
const POINTS: [title: string, text: string, words: string][] = [
  ["先想清楚五年後", "把「五年以後想過什麼樣的生活」寫在日曆上，每天看得到，忙的時候才知道為什麼要做。", "五年以後"],
  ["先把自己照顧好", "從早餐開始改，每天多喝一杯水。自己有改變，別人才會好奇。", "先把自己照顧好"],
  ["講錯也沒關係", "第一次分享講錯，對方笑了反而聊開了。真心比背得熟重要，重點記得寫下來。", "不要怕講錯"],
  ["被拒絕先關心他", "他拒絕的是這件事，不是你這個人。隔兩個禮拜再問他好不好，關心在前面、事情在後面。", "他拒絕的是這件事"],
  ["大家一起讀書", "每個禮拜固定一個晚上，一個人讀不完的分著讀，輪到誰，誰就上台講五分鐘。", "一起讀書"],
];
const QUIZ: { q: string; options: string[]; why: string; words: string }[] = [
  { q: "被拒絕以後，講者建議怎麼做？", options: ["過兩個禮拜再關心他", "馬上再講一次", "不要再聯絡他"], why: "關心在前面，事情在後面。", words: "隔兩個禮拜" },
  { q: "講者覺得第一次分享最重要的是什麼？", options: ["真心，不怕講錯", "把數字全部背起來", "講得越快越好"], why: "講錯了對方笑一笑，反而聊開了。", words: "不要怕講錯" },
  { q: "團隊讀書的時候，怎麼分工？", options: ["一個人讀完再教大家", "十個人分著讀、輪流上台", "請老師全部講完"], why: "一個人讀不完的，十個人分著讀。", words: "十個人分著讀" },
];
/** 示範的題目（AI 出題）：第一位講師的那一堂十題，和自己加的兩題。 */
const QS = ["怎麼知道自己為什麼要做？", "第一次分享緊張怎麼辦？", "被拒絕以後還要聯絡嗎？", "讀書會要怎麼開始？", "沒有人想上台怎麼辦？", "工作很忙怎麼擠出時間？", "先改變哪一個習慣最好？", "講錯話了要怎麼補救？", "要隔多久再關心他？", "一個人讀不完書怎麼辦？"];
const OWN = ["剛加入的第一個月要做什麼？", "家人不支持的時候怎麼溝通？"];
/** 假的回答：問 AI 等五秒（看得到「正在讀」的樣子），重點卡等三秒。不是問這兩種就回 null。 */
export async function demoSay(input: Chat): Promise<string | null> {
  const [guide, text] = [String(input.messages?.[0]?.content ?? ""), String(input.messages?.at(-1)?.content ?? "")];
  if (guide.includes('"quiz"')) {
    await new Promise((ok) => setTimeout(ok, 3000));
    return JSON.stringify({
      points: POINTS.map(([title, say, words]) => ({ title, text: say, at: numberOf(text, words) })),
      quiz: QUIZ.map((x) => ({ q: x.q, options: x.options, right: 0, why: x.why, at: numberOf(text, x.words) })),
    });
  }
  if (!/不是他本人|學習助理/.test(guide)) return null;
  await new Promise((ok) => setTimeout(ok, 5000));
  return `被拒絕的時候，先記得一件事：他拒絕的是這件事，不是你這個人 [${numberOf(text, "他拒絕的是這件事")}]。\n\n隔兩個禮拜，再問他一次最近好不好。關心放在前面，事情放在後面 [${numberOf(text, "隔兩個禮拜")}]。\n\n你心裡有沒有想到哪一位朋友，今天可以先傳一句問候給他？\n接著問：第一次分享要準備什麼？`;
}

const ago = (min: number): string => iso(Date.now() - min * 60_000);
export async function seedAsk(env: Env): Promise<void> {
  const db = env.DB;
  if (await row(db, "SELECT 1 FROM asks LIMIT 1")) return;
  const l = await row<{ play_id: string; media_id: string }>(db, "SELECT play_id, media_id FROM lessons WHERE id = 'l-n1'");
  if (!l) return;
  const lines = (await rows<{ part: number; j: string }>(db, "SELECT part, lines_json AS j FROM transcript_parts WHERE src = ? ORDER BY part LIMIT 12", l.media_id)).flatMap((p) =>
    (JSON.parse(p.j) as [number, number, string][]).map((x) => ({ sec: p.part * 60 + x[0], text: x[2] })),
  );
  const find = (words: string) => lines.find((x) => x.text.includes(words)) ?? lines[0]!;
  const cite = (words: string) => ({ lesson: "l-n1", doc: null, ...find(words) });
  const ask = (id: string, kind: string, target: string, by: string, min: number, question: string, answer: string, words: string[], more = "") =>
    st(db, "INSERT INTO asks (id, kind, target_id, member_id, question, state, answer, cites_json, uses_json, more, at, done_at) VALUES (?, ?, ?, ?, ?, 'done', ?, ?, ?, ?, ?, ?)", id, kind, target, by, question, answer, JSON.stringify(words.map(cite)), JSON.stringify(["l-n1"]), more, ago(min), ago(min));
  const points = POINTS.map(([title, text, words]): KeyPoint => ({ title, text, sec: find(words).sec }));
  const quiz = QUIZ.map((x, i): QuizItem => ({ q: x.q, options: [...x.options.slice(i), ...x.options.slice(0, i)], right: (3 - i) % 3, why: x.why, sec: find(x.words).sec }));
  const at = ago(500);
  await write(db, [
    ...[...QS, ...OWN].map((q, i) => st(db, "INSERT INTO ask_qs (id, person_id, play, q, word, ai, size, at) VALUES (?, 'p1', ?, ?, ?, ?, ?, ?)", `aq-${i}`, i < QS.length ? l.play_id : "", q, q.replace(/？$/, ""), Number(i < QS.length), 900 - i, at)),
    ask("ask-1", "person", "p1", "newbie", 60 * 26, "剛開始沒有人要上台分享，怎麼辦？", "我那時候就自己先上去。講得不好沒關係，大家反而覺得自己也可以。\n\n三個月以後，連最害羞的那一位都舉手了。你可以先從五分鐘的小分享開始，下次讀書會要不要試試看？", ["我就先上去", "最害羞的那一位"], "五分鐘的分享可以講什麼？"),
    ask("ask-2", "person", "p1", "partner2", 60 * 5, "工作很忙的時候，怎麼開始改變？", "我是從早餐開始改的，每天多喝一杯水，先把自己照顧好。\n\n小小的一件事，每天都做得到，才會一直做下去。你明天早上想先改哪一件？", ["我從早餐開始改"], "怎麼讓自己不會忘記？"),
    ask("ask-3", "lesson", l.play_id, "newbie", 90, "「關心在前面，事情在後面」是什麼意思？", "他的意思是：被拒絕以後，不要急著再講一次同一件事，先問對方最近好不好。\n\n隔兩個禮拜再關心他，讓他知道你在意的是他這個人。", ["隔兩個禮拜", "關心在前面"], "要隔多久再聯絡比較好？"),
    ask("ask-4", "course", "c-night", "partner2", 300, "剛開始要先看哪一支？", "可以先看「從一個決定開始」。講者從大夜班的生活講起，說他為什麼想改變、第一步做了什麼，很適合剛開始的人。", ["五年以後"], ""),
    st(db, "INSERT INTO lesson_cards (play_id, state, points_json, quiz_json, ver, by_id, at) VALUES (?, 'done', ?, ?, 1, 'partner2', ?)", l.play_id, JSON.stringify(points), JSON.stringify(quiz), ago(400)),
  ]);
}
