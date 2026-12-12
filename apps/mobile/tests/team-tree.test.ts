import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTree, layout, type TreeNode } from "../src/features/team/team-tree.ts";

// 我的團隊組織圖（杜杜龍 2026-12-12）：只照實際填寫的上手連線；沒填的人不掛到我底下；上手不在名單裡也畫圈圈。
const row = (memberId: string, name: string, uplinePlatinum = "", uplineDiamond = "") => ({ memberId, name, rankLabel: "", center: "", uplinePlatinum, uplineDiamond, lessons: 0, courses: 0, recent: 0, last: null });
const find = (n: TreeNode, pred: (x: TreeNode) => boolean): TreeNode | null => (pred(n) ? n : n.children.map((c) => find(c, pred)).find(Boolean) ?? null);

test("組織圖：上手鑽石→上手白金→我；沒填上手的人是獨立的樹", () => {
  const rows = [row("a", "王小明", "杜建龍"), row("b", "李大華"), row("c", "陳美玲", "王小明", "曾采婕&陳泰榮")];
  const f = buildTree(rows, { id: "me", name: "杜建龍", rank: "白金", uplinePlatinum: "蔡明智&郭芝芸", uplineDiamond: "曾采婕&陳泰榮" });
  assert.equal(f.virtual, true);
  const top = f.children[0]!;
  assert.equal(top.name, "曾采婕&陳泰榮", "我這棵樹最上面是上手鑽石");
  assert.equal(top.children[0]!.name, "蔡明智&郭芝芸", "上手白金在鑽石底下");
  assert.equal(top.children[0]!.children[0]!.id, "me", "我在上手白金底下");
  assert.deepEqual(find(f, (x) => x.id === "me")!.children.map((x) => x.id), ["a"], "只有填我為上手的人才是我的下線");
  assert.deepEqual(find(f, (x) => x.id === "a")!.children.map((x) => x.id), ["c"]);
  assert.ok(f.children.some((t) => t.id === "b"), "沒填上手的人自己一棵樹，不掛到我底下");
  assert.equal(find(f, (x) => x.id === "c")!.children.length, 0);
  const lay = layout(f, new Set());
  assert.ok(!lay.placed.some((p) => p.node.virtual), "總根不畫");
  assert.equal(lay.placed.find((p) => p.node.id === "me")!.parent!.node.name, "蔡明智&郭芝芸");
});
