/** 總編輯和小編（杜杜龍 2026-12-28）：總編輯有自己中心的全部權限；小編預設只能傳照片、上架和改自己的。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { FAKE_CARDS } from "../../../packages/member-kit/src/fake.ts";
import type { Card } from "../../../packages/shared/src/member.ts";
import type { CenterPage } from "../src/shared.ts";
import { encodePng } from "../src/domains/media/image.ts";
import { world } from "./world.ts";

const png = encodePng({ data: new Uint8ClampedArray(40 * 30 * 4).fill(90), width: 40, height: 30 }) as unknown as BodyInit;
const person = (id: string, roles: Card["roles"]): Card => ({ ...structuredClone(FAKE_CARDS.find((c) => c.id === "partner")!), id, code: null, name: `${id} 範例`, roles, titles: [], spouse: null, center: { id: "u1", name: "示範一中心" } });
const stage = () => world({ roster: { cards: [...FAKE_CARDS.map((c) => structuredClone(c)), person("chief", [{ role: "chief", unit: "u1" }]), person("editor", [])] } });
type World = Awaited<ReturnType<typeof stage>>;
const upload = async (w: World, who: string, unit = "u1") => {
  const r = await w.as(who).raw(`/api/v3/centers/${unit}/photos/edm`, { method: "POST", body: png });
  return { status: r.status, body: (await r.json()) as { photo: { id: string } } };
};
/** 一般會員可以先看到舊的、背後再更新：等更新好再看。 */
const page = async (w: World, who: string) => {
  w.env.MEMORY!.versionsAt = 0;
  await w.as(who).get("/centers/u1");
  await w.drain();
  return (await w.as(who).get<CenterPage>("/centers/u1")).body;
};

test("總編輯：管自己中心的小編和中心頁，別的中心管不到", async () => {
  const w = await stage();
  const chief = w.as("chief");
  assert.equal((await chief.put("/studio/editors/editor", { unit: "u1", create: true })).status, 200);
  assert.equal((await chief.get("/studio/editors")).status, 200);
  assert.equal((await page(w, "chief")).edit, true);
  assert.equal((await chief.put("/centers/u1/info", { address: "示範路 1 號" })).status, 200);
  assert.equal((await upload(w, "chief", "u2")).status, 403);
});

test("小編預設：傳得了海報、刪得了自己那一張；別人的、中心地址動不了", async () => {
  const w = await stage();
  assert.equal((await w.as("president").put("/studio/editors/editor", { unit: "u1", create: true })).status, 200);
  const theirs = await upload(w, "president");
  const mine = await upload(w, "editor");
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  const seen = await page(w, "editor");
  assert.deepEqual([seen.edit, seen.add, seen.mine], [false, true, [mine.body.photo.id]]);
  assert.equal((await w.as("editor").del(`/centers/u1/photos/${theirs.body.photo.id}`)).status, 403);
  assert.equal((await w.as("editor").del(`/centers/u1/photos/${mine.body.photo.id}`)).status, 200);
  assert.equal((await w.as("editor").put("/centers/u1/info", { address: "示範路 2 號" })).status, 403);
  // 不是小編的一般會員照樣不能傳
  assert.equal((await upload(w, "partner2")).status, 403);
});
