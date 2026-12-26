/** 分類、場地全站一起改名：課程、區塊、品牌、系列範本、三種身分的顏色一起換；復原要一模一樣。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TermsPage, TopicDoc } from "../src/shared.ts";
import { swapName } from "../src/shared.ts";
import { type World, world } from "./world.ts";

test("換名字：沒有就不動、換完重複的只留一個、拿掉", () => {
  assert.equal(swapName(["公益"], "培訓", "事業"), null);
  assert.deepEqual(swapName(["培訓", "公益", "事業"], "培訓", "事業"), ["事業", "公益"]);
  assert.deepEqual(swapName(["培訓", "公益"], "培訓", null), ["公益"]);
});
/** 會被換到的每一格。 */
const shot = (w: World) => ({
  courses: w.all("SELECT id, cats_json, location FROM courses ORDER BY id"), blocks: w.all("SELECT id, cats_json FROM blocks ORDER BY id"),
  brands: w.all("SELECT id, cats_json FROM brands ORDER BY id"), series: w.all("SELECT id, template_json FROM series ORDER BY id"),
});
async function start() {
  const w = await world();
  const [a, b] = w.all<{ id: string }>("SELECT id FROM courses ORDER BY id LIMIT 2");
  const raw = w.env.DB.raw;
  raw.prepare("UPDATE courses SET cats_json = ?, location = '舊會館' WHERE id = ?").run('["測試甲","測試乙"]', a!.id);
  raw.prepare("UPDATE courses SET cats_json = ?, location = '舊會館' WHERE id = ?").run('["測試甲"]', b!.id);
  raw.exec(`UPDATE blocks SET cats_json = '["測試甲"]' WHERE id = (SELECT MIN(id) FROM blocks); UPDATE brands SET cats_json = '["測試甲"]' WHERE id = (SELECT MIN(id) FROM brands)`);
  raw.exec(`UPDATE series SET template_json = '{"cats":["測試甲"],"location":"舊會館"}' WHERE id = (SELECT MIN(id) FROM series); UPDATE versions SET n = n + 1`);
  return { w, me: w.as("super"), a: a!.id };
}
const tags = async (w: World): Promise<string[]> => ((await w.as("super").get<{ topics: TopicDoc }>("/admin/audience")).body.topics.groups.flatMap((g) => g.tags));

test("分類改名、合在一起、復原", async () => {
  const { w, me, a } = await start();
  const doc = (await me.get<{ audience: object; topics: TopicDoc; ver: object }>("/admin/audience")).body;
  doc.topics.groups[0]!.tags.push("cat:測試甲");
  assert.equal((await me.put("/admin/audience", { audience: doc.audience, topics: doc.topics, ver: doc.ver })).status, 200);
  const before = shot(w);
  const page = (await me.get<TermsPage>("/admin/terms")).body;
  const row = page.cat.find((x) => x.name === "測試甲")!;
  assert.ok(row.n >= 2 && row.also.length === 2, JSON.stringify(row));
  assert.ok((await me.get<{ items: { id: string }[] }>(`/admin/terms/courses?kind=cat&name=${encodeURIComponent("測試甲")}`)).body.items.some((x) => x.id === a));

  const r = await me.post<{ undo: { id: string } }>("/admin/terms", { kind: "cat", from: "測試甲", to: " 測試乙 " });
  assert.equal(r.status, 200);
  assert.deepEqual(w.one("SELECT cats_json AS v FROM courses WHERE id = ?", a), { v: '["測試乙"]' }, "合在一起只留一個");
  assert.equal(JSON.stringify(shot(w)).includes("測試甲"), false, "全站都換了");
  assert.ok((await tags(w)).includes("cat:測試乙") && !(await tags(w)).includes("cat:測試甲"));
  assert.equal((await me.get<TermsPage>("/admin/terms")).body.cat.some((x) => x.name === "測試甲"), false);

  assert.equal((await me.post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.deepEqual(shot(w), before);
  assert.ok((await tags(w)).includes("cat:測試甲"));
});
test("場地改名、刪掉；沒有人用的、沒改名字的說得清楚；只有超級管理員能改", async () => {
  const { w, me } = await start();
  const before = shot(w);
  assert.equal((await me.post("/admin/terms", { kind: "place", from: "舊會館", to: "新會館" })).status, 200);
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) AS n FROM courses WHERE location = '新會館'").n, 2);
  assert.match(w.one<{ v: string }>("SELECT template_json AS v FROM series ORDER BY id LIMIT 1").v, /新會館/);
  const r = await me.post<{ undo: { id: string }; n: number }>("/admin/terms", { kind: "place", from: "新會館", to: "" });
  assert.equal(r.body.n, 2);
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) AS n FROM courses WHERE location = '新會館'").n, 0);
  await me.post(`/undo/${r.body.undo.id}`);
  assert.equal((await me.post("/admin/terms", { kind: "place", from: "新會館", to: "舊會館" })).status, 200);
  assert.deepEqual(shot(w), before);
  assert.equal((await me.post("/admin/terms", { kind: "place", from: "火星", to: "月球" })).status, 404);
  assert.equal((await me.post("/admin/terms", { kind: "place", from: "舊會館", to: "舊會館" })).status, 400);
  assert.equal((await me.post("/admin/terms", { kind: "x", from: "a", to: "b" })).status, 400);
  assert.equal((await w.as("secretary").post("/admin/terms", { kind: "place", from: "舊會館", to: "a" })).status, 403);
});

test("分類的短網址：設定、打開、改名和合併跟著走、復原", async () => {
  const { w, me } = await start();
  type Rows = { items: { kind: string; id: string; slug: string; old: string[] }[] };
  const cats = async () => Object.fromEntries((await me.get<Rows>("/studio/slugs")).body.items.filter((x) => x.kind === "cat").map((x) => [x.id, [x.slug, ...x.old]]));
  const set = (name: string, slug: string) => me.put(`/studio/slugs/cat/${encodeURIComponent(name)}`, { slug });
  const at = async (slug: string) => (await w.as("guest").get<{ to: string | null }>(`/at?path=${encodeURIComponent(`/${slug}`)}`)).body.to;
  const page = (name: string) => `/find?by=cat&value=${encodeURIComponent(name)}`;
  assert.equal((await set("沒有這一類", "none1")).status, 404);
  assert.equal((await set("測試甲", "cat-a")).status, 200);
  assert.equal((await set("測試甲", "cat-a2")).status, 200);
  assert.equal((await set("測試乙", "cat-a")).status, 409, "別人以前用過的不能拿");
  assert.deepEqual((await cats())["測試甲"], ["cat-a2", "cat-a"]);
  assert.equal(await at("cat-a2"), page("測試甲"));
  assert.equal(await at("CAT-A"), page("測試甲"), "以前的名稱、大小寫都打得開");
  assert.equal((await w.as("super").get<{ path: string }>(`/find/pick?kind=cat&value=${encodeURIComponent("測試甲")}`)).body.path, "/cat-a2");
  assert.equal((await w.as("partner").put(`/studio/slugs/cat/${encodeURIComponent("測試甲")}`, { slug: "x-cat" })).status, 403);

  const r = await me.post<{ undo: { id: string } }>("/admin/terms", { kind: "cat", from: "測試甲", to: "測試丙" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // 別人的第一次可能還拿到舊的目錄（背後同時換新的），所以本人先看一次。
  assert.deepEqual((await cats())["測試丙"], ["cat-a2", "cat-a"]);
  assert.equal(await at("cat-a2"), page("測試丙"), "改名：網址不變，打開是新的名字");
  await me.post(`/undo/${r.body.undo.id}`);
  assert.deepEqual((await cats())["測試甲"], ["cat-a2", "cat-a"]);

  assert.equal((await set("測試乙", "cat-b")).status, 200);
  const m = await me.post<{ undo: { id: string } }>("/admin/terms", { kind: "cat", from: "測試甲", to: "測試乙" });
  assert.deepEqual([(await cats())["測試乙"]![0], await at("cat-a2")], ["cat-b", page("測試乙")], "合在一起：留對方的短網址，這邊的也打得開");
  await me.post(`/undo/${m.body.undo.id}`);
  assert.deepEqual([(await cats())["測試甲"], (await cats())["測試乙"]], [["cat-a2", "cat-a"], ["cat-b"]]);
});
