/** 短網址、舊網址是什麼（GET /at）。預覽卡看 page.test.ts。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Domain } from "../src/kernel/domain.ts";
import { pickOwner } from "../src/kernel/at.ts";
import { NOWHERE, atUrl } from "../src/shared.ts";
import { world, type World } from "./world.ts";

const at = async (w: World, path: string, search = "") => (await w.as("guest").get(atUrl(path, search))).body as { kind: string; id: string; to: string | null; first: string[]; title?: string; pick?: { href: string; name: string }[]; rest?: string };

test("短網址是什麼：課程、系列、中心、人物、會員", async () => {
  const w = await world();
  const cases: [string, string, string, string | null][] = [
    ["/night/2026", "course", "c-night", null],
    ["/NIGHT/2026", "course", "c-night", null],
    ["/901/9", "course", "c-class", null],
    ["/course/c-night", "course", "c-night", "/night/2026"],
    ["/course/12", "course", "c-amway", null],
    ["/901/9/多出來的", "course", "c-class", "/901/9"],
    ["/night", "series", "s-night", null],
    ["/series/成功之夜", "series", "s-night", "/night"],
    ["/series/s-night", "series", "s-night", "/night"],
    ["/901", "center", "u1", null],
    ["/center/u1", "center", "u1", "/901"],
    ["/speaker001", "person", "p1", null],
    ["/TW1000007", "person", "p1", null],
    ["/沒有這個", "none", "", null],
    ["/901/沒有", "none", "", null],
    ["/course/沒有", "none", "", null],
    ["/TW9999999", "none", "", null],
  ];
  const got = [];
  for (const [p] of cases) got.push(await at(w, p));
  assert.deepEqual(got.map((x, i) => [cases[i]![0], x.kind, x.id, x.to]), cases);
  assert.deepEqual((await at(w, "/night/2026")).first, ["/courses/c-night"]);
});
test("舊網址要查資料的：中心用名稱、人物、教材、留言", async () => {
  const w = await world();
  const to = async (p: string, s = "") => (await at(w, p, s)).to;
  assert.equal(await to("/courses", "?center=" + encodeURIComponent("示範一中心")), "/901");
  assert.equal(await to("/courses", "?center=" + encodeURIComponent("示範一中心 901")), "/901");
  assert.equal(await to("/courses", "?center=" + encodeURIComponent("改過名字的中心 902")), "/902");
  assert.equal(await to("/people", "?sub=partner"), "/person/partner");
  assert.equal((await at(w, "/person/partner")).kind, "person");
  assert.equal(await to("/people", "?code=TW1000007"), "/TW1000007");
  assert.equal(await to("/learn/c-night/l-n1"), "/night/2026?1");
  assert.equal(await to("/comments/c-night"), "/course/c-night/comments");
});
test("會員編號：換過的帶到新的、夫妻共用的請他選、後面的東西問那一區", async () => {
  const locker: Domain = { name: "x", tables: {}, at: async (c, parts, owners) => (parts[1] === "LINE" ? (owners.length > 1 ? pickOwner(c, owners, parts.slice(1)) : { ...NOWHERE, kind: "locker", id: owners[0]!, rest: parts.slice(2).join("/") }) : null) };
  const w = await world({ more: [locker] });
  w.card("partner", { code: "TW1000007-1" });
  w.card("partner2", { code: "TW1000007-2" });
  const real = w.roster.byCode;
  w.roster.byCode = async (code) => (code === "TW5555555" ? { members: ["newbie"], code: "US1000009" } : code === "TW1000007" ? { members: ["partner", "partner2"], code: null } : real(code));
  assert.equal((await at(w, "/TW5555555/LINE/照片")).to, "/US1000009/LINE/%E7%85%A7%E7%89%87");
  assert.deepEqual((await at(w, "/TW1000007")).pick?.map((x) => [x.name, x.href]), [["林示範", "/TW1000007-1"], ["陳示範", "/TW1000007-2"]]);
  assert.deepEqual((await at(w, "/TW1000007/LINE/照片")).pick?.map((x) => x.href), ["/TW1000007-1/LINE/%E7%85%A7%E7%89%87", "/TW1000007-2/LINE/%E7%85%A7%E7%89%87"]);
  const one = await at(w, "/TW1000007-1/LINE/照片");
  assert.deepEqual([one.kind, one.id, one.rest], ["locker", "partner", "照片"]);
});
test("還沒上架的課：不把名稱說出去", async () => {
  const w = await world();
  const x = await at(w, "/course/c-draft");
  assert.deepEqual([x.kind, x.title], ["course", undefined]);
});
