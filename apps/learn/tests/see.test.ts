/**
 * 護欄：誰看得到。
 * 世界裡每一種看不到的課、每一種私人資料都寫了記號字（see-world.ts）；每一個讀的網址用每一種身分各打一次（see-shots.ts），
 * 不該出現的記號字出現了，就是有地方沒有經過「誰看得到」那一關。新增讀的網址要在 see-shots.ts 補一行，不然第一條會提醒。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Memory } from "../src/kernel/memory.ts";
import { SHELL } from "./cards.ts";
import { type Shot, WHO, leaks, mayUse } from "./see-kit.ts";
import { ACTS, type Act, PAGES, RAW, SHOTS } from "./see-shots.ts";
import { KINDS, type SeeWorld, seeWorld } from "./see-world.ts";

const w = await seeWorld({ files: { "/shell.json": SHELL } });
const GETS = (w.app.v3.routes as { method: string; path: string; need: string }[]).filter((r) => r.method === "GET");
/** 打不到「成功」的，各有原因。 */
const NEVER_OK: Record<string, string> = {
  "/learning/boards/:board": "只有自己的另一款 App 從內部連得到",
  "/reels/captions/:id": "要有那一段的密碼才給；給得對、看不到的拿不到，在 speech.test.ts 考",
  "/sound-test": "只有預覽版才有的測試頁", "/sound-test/file": "只有預覽版才有的測試頁",
  "/chat/live": "即時連線，一般的請求一律不收",
};
/** 給大家的東西，本來就放在共用快取。 */
const SHARED = new Set(["/media/clip"]);

type Hit = { who: string; at: string; path: string; need: string; s: Shot; status: number; body: string; cache: string };
async function* shoot(x: SeeWorld, who: readonly string[], only = (_: Shot, _path: string) => true): AsyncGenerator<Hit> {
  for (const name of who)
    for (const g of GETS)
      for (const s of (SHOTS[g.path] ?? []).filter((y) => only(y, g.path))) {
        const at = (s.all ? s.url : g.path + s.url).replace("{room}", String(x.room));
        const r = await x.as(name).get(at);
        const text = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
        yield { who: name, at, path: g.path, need: g.need, s, status: r.status, body: `${text}\n${r.headers.get("location") ?? ""}`, cache: r.headers.get("cache-control") ?? "" };
      }
}

/** 整頁打開一輪，回哪裡不對。 */
async function pages(x: SeeWorld, who: readonly string[]): Promise<string[]> {
  const bad: string[] = [];
  for (const name of who)
    for (const s of PAGES) {
      const r = await x.as(name).raw(s.url);
      const found = leaks(name, s, `${await r.text()}\n${r.headers.get("location") ?? ""}`);
      if (found.length) bad.push(`${name} ${s.url}：出現 ${found.join("、")}`);
      if (r.status >= 500) bad.push(`${name} ${s.url}：${r.status}`);
      if (/public|s-maxage/.test(r.headers.get("cache-control") ?? "")) bad.push(`${name} ${s.url}：放進大家共用的快取`);
    }
  return bad;
}

test("每一個讀的網址都寫好了怎麼打", () => {
  const paths = GETS.map((g) => g.path);
  assert.deepEqual(paths.filter((p) => !SHOTS[p]?.length), [], "新增了讀的網址：請在 tests/see-shots.ts 補一行");
  assert.deepEqual(Object.keys(SHOTS).filter((p) => !paths.includes(p)), [], "這些網址已經沒有了");
});

test("每一種身分 × 每一個讀的網址：看不到的沒有漏、別人的私人資料沒有漏、該擋的有擋", async () => {
  const bad: string[] = [];
  const ok = new Set<string>();
  for await (const h of shoot(w, Object.keys(WHO))) {
    const say = (what: string) => void bad.push(`${h.who} ${decodeURIComponent(h.at)}：${what}`);
    const good = h.status < 400;
    if (good) ok.add(h.path);
    if (h.status >= 500) say(`壞掉了 ${h.status} ${h.body.slice(0, 160)}`);
    if (!mayUse(h.who, h.need) && ![401, 403].includes(h.status) && h.need !== "internal") say(`不是他可以用的，卻回 ${h.status}`);
    if (good && /public|s-maxage/.test(h.cache) && !SHARED.has(h.path)) say(`放進大家共用的快取（${h.cache}）`);
    const found = leaks(h.who, h.s, h.body);
    if (found.length) say(`出現 ${found.join("、")}`);
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(GETS.map((g) => g.path).filter((p) => !ok.has(p) && !NEVER_OK[p]), [], "這些網址沒有一次成功：等於沒有檢查到，請補資料或改打法");
});

test("會員中心沒有回答：看到的不會變多，也不會把人登出", async () => {
  const x = await seeWorld({ files: { "/shell.json": SHELL } });
  const who = ["president", "partner", "consumer", "guest"];
  // 平常有人在用（登入的抄本、名單都存過一份），換到一台剛開機的機器，會員中心剛好斷線。
  for (const name of who) for (const at of ["/boot?path=/", "/home", "/me"]) await x.as(name).get(at);
  Object.assign(x.env, { MEMORY: new Memory() });
  x.down();
  const bad: string[] = [];
  const seen = Object.fromEntries(who.map((name) => [name, 0]));
  for await (const h of shoot(x, who, (s, path) => !!s.k || !path.startsWith("/admin"))) {
    const found = leaks(h.who, h.s, h.body);
    if (found.length) bad.push(`${h.who} ${decodeURIComponent(h.at)}：出現 ${found.join("、")}`);
    if (h.who !== "guest" && h.status === 401) bad.push(`${h.who} ${h.at}：被當成沒有登入`);
    if (h.status === 200) seen[h.who]!++;
  }
  bad.push(...(await pages(x, who)));
  assert.deepEqual(bad, []);
  assert.ok(Object.values(seen).every((n) => n > 150), `大部分的頁要照樣打得開，不然等於沒有檢查到：${JSON.stringify(seen)}`);
});

test("整頁打開、分享出去的預覽卡：看不到的只有標題和封面，草稿、私密檔案什麼都沒有", async () => {
  assert.deepEqual(await pages(w, ["partner", "newbie", "consumer", "guest"]), []);
});

test("檔案的出口：猜到位置也一樣，沒有簽名、沒有票就拿不到", async () => {
  for (const who of ["super", "partner", "guest"])
    for (const at of RAW) {
      const r = await w.as(who).raw(at);
      assert.ok(r.status >= 400, `${who} ${at} → ${r.status}`);
    }
});

// 會改到世界裡的東西，一定要放在最後。
test("會把內容回給他的動作（打開附件、問 AI、貼網址、放進清單…）：一樣要過這一關；做完以後別人也看不到不該看的", async () => {
  const bad: string[] = [];
  const ok = new Set<string>();
  const type = (a: Act) => a.s.url.replace(new RegExp(`-(${KINDS.join("|")})`), "");
  for (const who of ["super", "president", "editor", "partner", "newbie", "consumer", "guest"])
    for (const a of ACTS) {
      // 一天的次數、留言太快都不是這裡要看的。
      w.run("DELETE FROM ai_uses");
      w.run("DELETE FROM comments WHERE body LIKE '%謝謝'");
      const mine = (x: string) => x.replaceAll("{who}", who);
      const at = mine(a.s.url);
      const r = await w.as(who)[a.put ? "put" : "post"](at, JSON.parse(mine(JSON.stringify(a.body))));
      const text = JSON.stringify(r.body);
      const found = leaks(who, a.s, a.typed ? text.replace(/zz[a-z]+Se\w*/g, "") : text);
      if (found.length) bad.push(`${who} ${at} ${JSON.stringify(a.body)}：出現 ${found.join("、")}`);
      if (r.status >= 500) bad.push(`${who} ${at}：壞掉了 ${r.status} ${text.slice(0, 160)}`);
      if (r.status < 400) ok.add(type(a));
    }
  // 後台改成「排除，不用」：每個人只拿得到他看得到的那幾堂講過的話，別人問過、存起來的答案也不可以拿給他。
  assert.equal((await w.as("super").put("/admin/settings/ask", { change: { all: false } })).status, 200);
  w.run("UPDATE versions SET n = n + 1");
  Object.assign(w.env, { MEMORY: new Memory() });
  for (const who of ["super", "partner", "newbie", "consumer"])
    for (const a of ACTS.filter((x) => x.s.said)) {
      w.run("DELETE FROM ai_uses");
      const r = await w.as(who).post(a.s.url, a.body);
      const found = leaks(who, { ...a.s, said: undefined }, JSON.stringify({ ...(r.body as { row?: object }).row, cites: [] }));
      if (found.length) bad.push(`排除 ${who} ${a.s.url}：出現 ${found.join("、")}`);
    }
  // 權限大的人問過、留過言、放進清單以後，後面的人再讀一次。
  const after = ["/ask/:kind/:id", "/cards/:id", "/comments", "/lists", "/lists/:id", "/people/:id", "/members/:id/picks", "/me", "/home", "/boot"];
  for await (const h of shoot(w, ["partner", "consumer", "guest"], (_, path) => after.includes(path))) {
    const found = leaks(h.who, h.s, h.body);
    if (found.length) bad.push(`之後 ${h.who} ${decodeURIComponent(h.at)}：出現 ${found.join("、")}`);
  }
  assert.deepEqual(bad, []);
  // 別人的私密檔案（lk1、lkv）本來就誰都不行。
  assert.deepEqual([...new Set(ACTS.map(type))].filter((x) => !ok.has(x) && !/locker|lk1|lkv/.test(x)), [], "這些動作沒有一次成功：等於沒有檢查到");
});
