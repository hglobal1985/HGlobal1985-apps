/** 操作紀錄：分類、挑人、找字、往前翻、名字和網址。 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LOG_GROUPS, type LogPage, logSay } from "../src/shared.ts";
import { world } from "./world.ts";

const put = (w: Awaited<ReturnType<typeof world>>, by: string, action: string, kind: string, target: string, detail = "", at = new Date().toISOString()) =>
  w.env.DB.raw.prepare("INSERT INTO audit (at, by_id, action, kind, target_id, detail) VALUES (?, ?, ?, ?, ?, ?)").run(at, by, action, kind, target, detail);
const get = async (w: Awaited<ReturnType<typeof world>>, qs = "") => (await w.as("super").get<LogPage>(`/admin/log${qs}`)).body;

test("人改的和系統做的分開；名字、課名、網址都有；只有超級管理員看得到", async () => {
  const w = await world();
  const course = w.one("SELECT id, title FROM courses WHERE trashed_at IS NULL LIMIT 1") as { id: string; title: string };
  put(w, "secretary", "course.update", "course", course.id, "標題、時間");
  put(w, "", "release.back", "release", "v2", "自動換回上一版：錯誤變多");
  put(w, "super", "setting", "setting", "quotes", "加了一句");
  put(w, "super", "course.trash", "course", course.id, course.title);
  const people = await get(w);
  assert.deepEqual(people.items.map((x) => x.say), ["把課程丟進回收桶", "改設定", "改課程"]);
  assert.equal(people.items[0]!.detail, "", "說明和課名一樣就不重複寫");
  assert.equal(people.items[1]!.target, "學習金句");
  assert.equal(people.items[1]!.href, "/admin/quotes");
  assert.equal(people.items[2]!.target, course.title);
  assert.ok(people.items[2]!.href.startsWith("/"));
  assert.ok(people.items[2]!.by!.name);
  const auto = await get(w, "?by=auto");
  assert.deepEqual(auto.items.map((x) => [x.by, x.detail]), [[null, "自動換回上一版：錯誤變多"]]);
  assert.deepEqual((await get(w, "?group=setting")).items.map((x) => x.say), ["改設定"]);
  assert.equal((await get(w, "?who=secretary")).items.length, 1);
  assert.equal((await get(w, `?q=${encodeURIComponent("時間")}`)).items.length, 1);
  assert.equal((await get(w, `?q=${encodeURIComponent(course.title)}`)).items.length, 2, "打課名也找得到，說明裡沒寫也一樣");
  assert.equal((await get(w, `?q=${encodeURIComponent("100%")}`)).items.length, 0);
  assert.equal((await w.as("secretary").get("/admin/log")).status, 403);
});
test("一頁 40 筆，往前翻不重複也不漏；每一種看法都用得到索引", async () => {
  const w = await world();
  for (let i = 0; i < 95; i++) put(w, i % 3 ? "super" : "", i % 2 ? "course.update" : "series.settings", i % 2 ? "course" : "series", "x", `第 ${i} 筆`);
  const seen: number[] = [];
  let next: string | null = "";
  let pages = 0;
  while (next !== null) {
    const p: LogPage = await get(w, `?group=course${next ? `&after=${next}` : ""}`);
    seen.push(...p.items.map((x) => x.id));
    next = p.next;
    pages++;
  }
  assert.equal(pages, 2);
  assert.equal(new Set(seen).size, 63);
  assert.deepEqual(seen, [...seen].sort((a, b) => b - a));
  w.env.DB.scans.clear();
  for (const qs of ["", "?by=auto", "?who=super", "?group=course", "?group=system&by=auto"]) await get(w, qs);
  assert.deepEqual([...w.env.DB.scans].filter(([, tables]) => tables.includes("audit")), []);
});
test("程式裡寫紀錄的每一種，分類都找得到、中文都讀得懂", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const kinds = new Set<string>(LOG_GROUPS.flatMap((g) => g.kinds as readonly string[]));
  const bad: string[] = [];
  for (const f of readdirSync(root, { recursive: true }) as string[]) {
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(join(root, f), "utf8").matchAll(/\baudit(?:By)?\([^"]*"([a-z.]+)", "([a-z]+)"/g)) {
      const say = logSay(m[1]!, m[2]!);
      if (!kinds.has(m[2]!) || /[a-z]{3}/.test(say)) bad.push(`${f}：${m[1]}（${m[2]}）`);
    }
  }
  assert.deepEqual(bad, [], "到 packages/shared/src/log.ts 補上分類或中文");
});
