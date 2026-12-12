import assert from "node:assert/strict";
import { test } from "node:test";
import { CELL_W, buildTree, layout, pathTo, topRole, type TreeNode } from "../src/features/team/team-tree.ts";

// 我的團隊組織圖（杜杜龍 2026-12-12）：只照實際填寫的上手連線；沒填的人不掛到我底下；上手不在名單裡也畫圈圈。
const row = (memberId: string, name: string, uplinePlatinum = "", uplineDiamond = "") => ({ memberId, name, rankLabel: "", center: "", uplinePlatinum, uplineDiamond, lessons: 0, courses: 0, recent: 0, last: null });
const find = (n: TreeNode, pred: (x: TreeNode) => boolean): TreeNode | null => (pred(n) ? n : n.children.map((c) => find(c, pred)).find(Boolean) ?? null);

test("組織圖：上手鑽石→上手白金→我；沒填上手的人是獨立的樹", () => {
  const rows = [row("a", "王小明", "杜建龍"), row("b", "李大華"), row("c", "陳美玲", "王小明", "曾采婕&陳泰榮")];
  const f = buildTree(rows, { id: "me", name: "杜建龍", rank: "白金", uplinePlatinum: "蔡明智&郭芝芸", uplineDiamond: "曾采婕&陳泰榮" });
  assert.equal(f.company, true, "最上面是安麗公司（所有人共同的上線）");
  assert.equal(f.name, "安麗公司");
  const top = f.children[0]!;
  assert.equal(top.name, "曾采婕&陳泰榮", "我這棵樹最上面是上手鑽石");
  assert.equal(top.children[0]!.name, "蔡明智&郭芝芸", "上手白金在鑽石底下");
  assert.equal(top.children[0]!.children[0]!.id, "me", "我在上手白金底下");
  assert.deepEqual(find(f, (x) => x.id === "me")!.children.map((x) => x.id), ["a"], "只有填我為上手的人才是我的下線");
  assert.deepEqual(find(f, (x) => x.id === "a")!.children.map((x) => x.id), ["c"]);
  assert.ok(f.children.some((t) => t.id === "b"), "沒填上手的人自己一棵樹，不掛到我底下");
  assert.equal(find(f, (x) => x.id === "c")!.children.length, 0);
  const lay = layout(f, new Set());
  assert.equal(lay.placed[0]!.node.company, true, "安麗公司也畫出來（在最上面）");
  assert.equal(lay.placed.find((p) => p.node.id === "b")!.parent!.node.company, true, "沒填上手的人接在安麗公司底下");
  assert.equal(lay.placed.find((p) => p.node.id === "me")!.parent!.node.name, "蔡明智&郭芝芸");
});

test("組織圖：沒有再往下的下線 5 位以上排成方陣，整張圖不會太寬；連線不穿過任何人", () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(`m${i}`, `夥伴${i}`, "杜建龍"));
  const f = buildTree(rows, { id: "me", name: "杜建龍", rank: "白金", uplinePlatinum: "", uplineDiamond: "" });
  const lay = layout(f, new Set());
  assert.ok(lay.width < 8 * CELL_W, `30 位下線排成方陣（寬 ${lay.width}）`);
  assert.equal(lay.placed.length, 32, "安麗公司＋我＋30 位");
  // 每一段線都是水平或垂直，而且不會穿過任何一格的頭像。
  for (const [x1, y1, x2, y2] of lay.segs) {
    assert.ok(x1 === x2 || y1 === y2, "直角線");
    for (const p of lay.placed) {
      const r = 32;
      const hitX = Math.min(x1, x2) < p.x + r && Math.max(x1, x2) > p.x - r;
      const hitY = Math.min(y1, y2) < p.y + r - 2 && Math.max(y1, y2) > p.y - r + 2;
      assert.ok(!(hitX && hitY), `線 ${[x1, y1, x2, y2]} 穿過 ${p.node.name} 的頭像`);
    }
  }
  // 收起我：只剩安麗公司和我。
  assert.equal(layout(f, new Set(["me"])).placed.length, 2);
});

test("組織圖：最高職務、往上的路徑", () => {
  assert.equal(topRole(["審核員", "會長"]), "會長");
  assert.equal(topRole(["小編", "超級管理員", "總部秘書"]), "超級管理員");
  assert.equal(topRole(["自訂職務", "音控"]), "音控");
  assert.equal(topRole([]), "");
  const f = buildTree([row("a", "王小明", "杜建龍")], { id: "me", name: "杜建龍", rank: "", uplinePlatinum: "", uplineDiamond: "" });
  assert.deepEqual(pathTo(f, "a"), ["__amway", "me"]);
});
