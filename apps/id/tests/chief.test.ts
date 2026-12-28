/** 總編輯：誰能指派誰、每個中心幾位、換中心自動收回。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { U1, U2 } from "../dev/seed.ts";
import { grantable } from "../../../packages/shared/src/member.ts";
import type { RoleList } from "../src/members/roles.ts";
import { viewerAnswer, warmUp } from "../src/roster/handler.ts";
import { as, rowsOf, world, type World } from "./world.ts";

const rolesOf = (w: World, id: string) => rowsOf<{ role: string; unit: string }>(w.roster, "SELECT role, unit FROM roles WHERE member_id = ? ORDER BY role", id).map((r) => `${r.role}@${r.unit === U1 ? "1" : r.unit === U2 ? "2" : "-"}`);
const set = (role: string, member: string, unit = U1, on = true) => ({ member, role, unit, on });

test("會長指派自己中心的總編輯；總編輯指派自己中心的其他職務，不能動總編輯和會長", async () => {
  const w = await world();
  const president = await as(w, "president");
  await president.no("roles/set", set("chief", "newbie", U2), "forbidden"); // 別的中心
  await president.no("roles/set", set("chief", "newbie"), "forbidden"); // 不是自己中心的人
  await president.no("roles/set", set("president", "partner"), "forbidden");
  await president.no("roles/set", { member: "partner", role: "secretary", on: true }, "forbidden");
  await president.ok("roles/set", set("chief", "partner"));

  const chief = await as(w, "partner");
  await chief.ok("roles/set", set("course", "partner2"));
  await chief.no("roles/set", set("chief", "partner2"), "forbidden");
  await chief.no("roles/set", set("president", "president", U1, false), "forbidden");
  const list = await chief.ok<RoleList>("roles/list");
  assert.deepEqual(list.units, [U1]);
  assert.ok(!list.can.some((x) => ["chief", "president", "super_admin", "secretary"].includes(x.role)));
  assert.deepEqual(list.list.map((x) => x.id).sort(), ["partner", "partner2", "president", "sound"]);

  // 沒有這些職務的人進不來
  await (await as(w, "partner2")).no("roles/list", {}, "forbidden");
  assert.deepEqual(grantable({ roles: [], center: { id: U1, name: "示範一中心" } }).roles, []);
});

test("每個中心的總編輯有人數上限，超級管理員可以改", async () => {
  const w = await world();
  const [president, boss] = [await as(w, "president"), await as(w, "super")];
  await president.ok("roles/set", set("chief", "partner"));
  await president.ok("roles/set", set("chief", "partner2"));
  await president.no("roles/set", set("chief", "sound"), "chief_full");
  await (await as(w, "secretary")).no("settings/save", { key: "chief_max", value: 3 }, "forbidden");
  await boss.ok("settings/save", { key: "chief_max", value: 3 });
  await president.ok("roles/set", set("chief", "sound"));
});

test("換中心：總編輯自動收回，跟著那一次改動一起復原", async () => {
  const w = await world();
  const boss = await as(w, "super");
  await boss.ok("roles/set", set("chief", "partner2"));
  const moved = await boss.ok<{ batch: string }>("people/save", { id: "partner2", fields: { education_center: { id: U2 } } });
  assert.deepEqual(rolesOf(w, "partner2"), []);
  await boss.ok("changes/undo", { batch: moved.batch });
  assert.deepEqual(rolesOf(w, "partner2"), ["chief@1"]);

  // 就算那一筆還在（不是從這裡改的中心），不在那個中心也不算數
  w.roster.raw.prepare("UPDATE persons SET unit = ? WHERE id = 'partner2'").run(U2);
  const { ladder } = await warmUp(w.roster);
  assert.deepEqual((await viewerAnswer(w.roster, "https://id", ladder, "partner2", "2026-12-25T04:00:00.000Z"))!.card.roles, []);
});
