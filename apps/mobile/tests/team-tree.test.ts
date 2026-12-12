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

test("組織圖：下線全部同一列、從上線拉直線放射到每一位（像太陽光）", () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(`m${i}`, `夥伴${i}`, "杜建龍"));
  const f = buildTree(rows, { id: "me", name: "杜建龍", rank: "白金", uplinePlatinum: "", uplineDiamond: "" });
  const lay = layout(f, new Set());
  assert.equal(lay.placed.length, 32, "安麗公司＋我＋30 位");
  assert.equal(lay.width, 30 * CELL_W, "30 位下線排成同一列（不換列、不排方陣）");
  const me = lay.placed.find((p) => p.node.id === "me")!;
  const kids = lay.placed.filter((p) => p.parent === me);
  assert.equal(new Set(kids.map((k) => k.top)).size, 1, "下線都在同一層");
  assert.ok(Math.abs(me.x - lay.width / 2) < 1, "上線在下線群的正中間");
  for (const k of kids) {
    assert.ok(lay.segs.some(([x1, , x2]) => x1 === me.x && x2 === k.x), `從我拉一條直線到 ${k.node.name}`);
  }
  assert.equal(lay.segs.length, lay.placed.length - 1, "每位（除了最上面）剛好一條線，沒有折線");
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

test("組織圖：上手名字後面接獎銜也對到同一位會員（杜杜龍 2026-12-12「王儷凱皇冠大使」與「王儷凱」）", () => {
  const rows = [{ ...row("w", "王儷凱"), rankLabel: "皇冠大使" }, row("t", "湯惠榮", "", "王儷凱皇冠大使"), row("q", "邱讌涵", "", "王儷凱"), row("x", "某甲", "", "李四鑽石"), row("y", "某乙", "", "李四")];
  const f = buildTree(rows, { id: "me", name: "杜建龍", rank: "白金", uplinePlatinum: "", uplineDiamond: "" });
  const w = find(f, (x) => x.id === "w")!;
  assert.deepEqual(w.children.map((x) => x.id).sort(), ["q", "t"], "兩種寫法都接在同一個王儷凱底下");
  assert.equal(find(f, (x) => x.name === "王儷凱皇冠大使"), null, "不再多一個「王儷凱皇冠大使」圈圈");
  const li = find(f, (x) => x.id.startsWith("name:") && x.name === "李四")!;
  assert.deepEqual(li.children.map((x) => x.id).sort(), ["x", "y"], "不在名單裡的人也合併成同一個圈圈、名字去掉獎銜");
});
