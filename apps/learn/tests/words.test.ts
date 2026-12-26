/** 影片的關鍵字：AI 讀、字典整理、單支影片、逐字稿再讀一次。全部用假的 AI。 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { lines, sampleLines } from "../src/domains/words/lines.ts";
import { TRIES } from "../src/domains/words/plays.ts";
import { playWordsJob, wordsCron, wordsJob } from "../src/domains/words/read.ts";
import { Job } from "../src/kernel/jobs.ts";
import { world } from "./world.ts";

const noLines = lines.of;
afterEach(() => void (lines.of = noLines));

type Row = { word: string; state: string; n: number; also: string[]; eg: { title: string } | null };
/** answer 收到這次問的標題清單，回每一支的詞；null＝漏掉沒回。 */
async function wordWorld(answer: (titles: string[]) => (string[] | null)[]) {
  const asked: string[] = [];
  const say = { raw: null as string | null };
  const w = await world({
    env: {
      AI: {
        run: async (_m: string, input: { messages: { content: string }[] }) => {
          const text = input.messages.at(-1)!.content;
          asked.push(text);
          const titles = [...text.matchAll(/^\d+\. (.+?)（課程：/gm)].map((x) => x[1]!);
          return { response: say.raw ?? JSON.stringify(answer(titles).flatMap((k, i) => (k ? [{ i: i + 1, k }] : []))), usage: { prompt_tokens: 900, completion_tokens: 90 } };
        },
      },
    } as never,
  });
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  const page = async () => (await w.as("super").get("/admin/words")).body as { rows: Row[]; read: { all: number; left: number; tr: number; stuck: number } };
  return { ...w, asked, say, job, page, read: async () => (await wordsJob(job()), page()) };
}
const wordsOf = (title: string): string[] => (/營養|蛋白素/.test(title) ? ["營養補充"] : /偏鄉/.test(title) ? ["公益", "閱讀"] : /短片/.test(title) ? ["夢想"] : ["新人入門"]);

test("看標題讀：有沒讀的才排、一次一批、讀完就不再花額度；讀好的詞變成標籤", async () => {
  const w = await wordWorld((t) => t.map(wordsOf));
  const before = await w.page();
  assert.ok(before.read.all > 3);
  assert.equal(before.read.left, before.read.all);
  assert.match((await wordsCron(w.job())).note, /還有/);
  await w.drain(true);
  assert.equal(w.asked.length, Math.ceil(before.read.all / 15));
  const after = await w.page();
  assert.deepEqual([after.read.left, after.read.stuck], [0, 0]);
  assert.ok(after.rows.some((r) => r.word === "公益" && r.state === "new" && r.n === 1 && r.eg?.title === "送書到偏鄉"));
  assert.equal((await wordsCron(w.job())).note, "");
  // 三種身分那一頁挑標籤時找得到，影片也帶著它。
  const book = (await w.as("super").get("/admin/audience")).body.book as { tags: { key: string; n: number }[]; lessons: { title: string; tags: string[] }[] };
  assert.ok(book.tags.some((t) => t.key === "kw:夢想" && t.n > 0));
  assert.ok(book.lessons.find((l) => l.title === "送書到偏鄉")!.tags.includes("kw:公益"));
  assert.equal((await w.as("secretary").get("/admin/words")).status, 403);
});

test("AI 漏掉的試三次就停；按「現在就讀」再給一次機會；回答看不懂也不會一直花", async () => {
  const w = await wordWorld((t) => t.map((x) => (/偏鄉/.test(x) ? null : wordsOf(x))));
  for (let i = 0; i < TRIES; i++) await w.read();
  let p = await w.page();
  assert.deepEqual([p.read.left, p.read.stuck], [0, 1]);
  const n = w.asked.length;
  await w.read();
  assert.equal(w.asked.length, n, "放棄了就不再問");
  assert.equal((await w.as("super").post("/admin/words/read")).body.n, 1);
  await w.drain(true);
  assert.equal(w.asked.length, n + 1);
  w.say.raw = "今天天氣很好";
  p = await w.read();
  assert.equal(p.read.left + p.read.stuck, 1);
});

test("字典：不要、併成同一個、拆開、全部留用，每一步都可以復原；內容種類跟著換", async () => {
  const w = await wordWorld((t) => t.map(wordsOf));
  await w.read();
  const s = w.as("super");
  const act = async (b: object) => {
    const r = await s.post("/admin/words", b);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.undo.id as string;
  };
  const undo = async (id: string) => assert.equal((await s.post(`/undo/${id}`)).status, 200);
  const has = async (word: string) => (await w.page()).rows.find((r) => r.word === word);
  // 不要：影片上馬上沒有這個詞。
  const off = await act({ act: "off", word: "夢想" });
  assert.deepEqual([(await has("夢想"))!.state, (await has("夢想"))!.n], ["off", 0]);
  await undo(off);
  assert.equal((await has("夢想"))!.state, "new");
  assert.ok((await has("夢想"))!.n > 0);
  // 併：公益 → 做公益；三種身分用到「公益」這個詞的內容種類一起換。
  const before = (await s.get("/admin/audience")).body;
  const groups = before.topics.groups.map((g: { id: string; tags: string[] }) => (g.id === "char" ? { ...g, tags: [...g.tags, "kw:公益"] } : g));
  assert.equal((await s.put("/admin/audience", { audience: before.audience, topics: { ...before.topics, groups }, ver: before.ver })).status, 200);
  const tagsNow = async () => (await s.get("/admin/audience")).body.topics.groups.find((g: { id: string }) => g.id === "char").tags as string[];
  const into = await act({ act: "into", word: "公益", to: "做公益" });
  assert.deepEqual([(await has("做公益"))!.also, await has("公益")], [["公益"], undefined]);
  assert.ok((await tagsNow()).includes("kw:做公益") && !(await tagsNow()).includes("kw:公益"));
  // 再把「做公益」併進別的：原本併進來的一起搬過去；併回自己擋下來。
  await act({ act: "into", word: "做公益", to: "閱讀" });
  assert.deepEqual((await has("閱讀"))!.also.sort(), ["做公益", "公益"].sort());
  assert.equal((await has("閱讀"))!.n, 1);
  assert.equal((await s.post("/admin/words", { act: "into", word: "閱讀", to: "閱讀" })).status, 400);
  // 換成用「公益」這個寫法當主要的。
  await act({ act: "into", word: "閱讀", to: "公益" });
  assert.deepEqual((await has("公益"))!.also.sort(), ["做公益", "閱讀"].sort());
  await act({ act: "split", word: "閱讀" });
  assert.ok(await has("閱讀"));
  await undo(into);
  assert.ok((await tagsNow()).includes("kw:公益"));
  const all = await act({ act: "all" });
  assert.ok((await w.page()).rows.every((r) => r.state !== "new"));
  await undo(all);
  assert.ok((await w.page()).rows.some((r) => r.state === "new"));
});

test("單支影片：人改過就鎖住，AI 不再動；重新讀留著人加的詞；復原回到原本", async () => {
  const w = await wordWorld((t) => t.map(wordsOf));
  await w.read();
  const s = w.as("super");
  const get = async () => (await s.get("/admin/words/lessons/l-g1")).body as { words: { word: string; src: string }[]; locked: boolean; basis: string; tags: { label: string }[] };
  const names = async () => (await get()).words.map((x) => x.word);
  assert.deepEqual(await names(), ["公益", "閱讀"]);
  assert.ok((await get()).tags.some((t) => t.label === "公益"), "課程的分類也列出來");
  const add = await s.put("/admin/words/lessons/l-g1", { add: "「志工」" });
  assert.deepEqual([add.status, add.body.locked], [200, true]);
  await s.put("/admin/words/lessons/l-g1", { drop: "閱讀" });
  assert.deepEqual(await names(), ["志工", "公益"]);
  // 鎖住的：背景工作和逐字稿都不會動它。
  w.env.DB.raw.exec("UPDATE play_word_state SET basis = ''");
  await w.read();
  assert.deepEqual(await names(), ["志工", "公益"]);
  const again = await s.post("/admin/words/lessons/l-g1/read");
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.deepEqual([await names(), (await get()).locked], [["志工", "公益", "閱讀"], false]);
  assert.equal((await s.post(`/undo/${again.body.undo.id}`)).status, 200);
  assert.deepEqual([await names(), (await get()).locked], [["志工", "公益"], true]);
  assert.equal((await s.put("/admin/words/lessons/l-g1", { add: "123" })).status, 400);
  assert.equal((await s.get("/admin/words/lessons/沒有")).status, 404);
});

test("逐字稿做好：再讀一次，附上是從哪一句看到的；太長的平均取幾段", async () => {
  const w = await wordWorld((t) => t.map(wordsOf));
  await w.read();
  const play = w.one("SELECT play_id FROM lessons WHERE id = 'l-g1'")!.play_id as string;
  assert.equal(await playWordsJob(w.job(), { play }), undefined, "還沒有逐字稿就不做");
  assert.equal((await w.page()).read.tr, 0);
  lines.of = async () => [[0, 4, "大家好"], [4, 9, "我們一起送書到偏鄉"], [9, 12, "讓孩子愛上看書"]];
  w.say.raw = JSON.stringify([{ w: "閱讀推廣", n: 2 }, { w: "公益", n: 99 }]);
  await playWordsJob(w.job(), { play });
  const l = (await w.as("super").get("/admin/words/lessons/l-g1")).body;
  assert.deepEqual([l.basis, l.words[0]], ["tr", { word: "閱讀推廣", src: "ai", quote: "大家好 我們一起送書到偏鄉 讓孩子愛上看書", sec: 4 }]);
  assert.equal((await w.page()).read.tr, 1);
  const long = Array.from({ length: 800 }, (_, i) => [i, i + 1, "一".repeat(20)] as const);
  const some = sampleLines(long, 2000);
  assert.ok(some.length <= 100 && some[0]![0] === 0 && some.at(-1)![0] > 700);
});
