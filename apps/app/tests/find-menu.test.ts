/** 找課的版面計算：十區一次看完、左右對齊、捲到哪一區、只畫附近、抽卡的光、網址上打開的那一格。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineWidth } from "../../../packages/kit/src/ui/fit-line.ts";
import type { MenuTile } from "../../../packages/shared/src/walk/find.ts";
import { insideOf } from "../../../packages/shared/src/first/walk.ts";
import { chapterHeight, chaptersOf, isWide, lampSteps, railAt, rowsNear, rowUnder, sameSpot, shapeOf, windowAt, zoneAt, type Placed, type Room } from "../src/features/find/menu-shape.ts";

const tile = (i: number, kind: MenuTile["kind"] = "series"): MenuTile => ({ kind, id: String(i), path: "/x", title: "示範", pic: null, logo: false, tint: "", on: null, note: "" });
const zone = (n: number) => ({ tiles: Array.from({ length: n }, (_, i) => tile(i)) });
const room = (width: number, height: number, k = 1, large = false): Room => ({ width, height, large, big: k >= 1.4, fs: (n) => n * k, sz: (n) => n * Math.min(k, 1.5), em: lineWidth });
const PHONE = room(390, 664);
const TEN = ["我的上台", "寰宇課程", "寰宇教育中心", "安麗官方資源", "安麗品牌館", "相簿", "皇后鍋食譜", "課程檔案下載", "Line雲端頻道", "繳作業"];

test("手機第一個畫面：十區剛好排滿、不用捲，每一區四張封面都放得下", () => {
  for (const r of [PHONE, room(360, 580), room(390, 487), room(430, 740), room(820, 980, 1.1, true), room(1180, 640, 1.1, true)]) {
    const s = shapeOf(r, TEN);
    assert.ok(s.rail.fits, `${r.width}×${r.height} 左邊放得下十區`);
    assert.ok(s.rail.total <= r.height + 1);
    assert.ok(s.over.n >= 4 && s.over.n * s.over.w + (s.over.n - 1) * s.over.gap + s.over.pad * 2 <= s.pane + 0.5);
    assert.ok(s.over.h <= s.rail.row - 4, "封面不會高過左邊那一格");
    assert.equal(s.over.total, s.rail.total, "左右一樣高才對得齊");
  }
  assert.ok(shapeOf(room(1180, 640, 1.1, true), TEN).over.n > shapeOf(room(820, 980, 1.1, true), TEN).over.n - 1);
  assert.equal(shapeOf(PHONE, TEN).rail.look, "tall");
  assert.equal(shapeOf(room(390, 487), TEN).rail.look, "flat");
});
test("字放大到 220%：左邊自己捲，一格裝得下兩行名稱，右邊的字也有地方放", () => {
  const s = shapeOf(room(390, 600, 2.2), TEN);
  assert.equal(s.rail.fits, false);
  assert.ok(s.rail.row >= s.rail.name * 2.5 + 20);
  assert.ok(s.rail.w <= 150 && s.pane >= 240);
  assert.equal(s.cell.cols, 1);
  assert.ok(s.cell.name >= s.cell.size * 2.5);
  // 兩邊一起走，右邊離開第一個畫面以後，左邊讓目前那一區看得到。
  const most = s.rail.total - s.view;
  assert.equal(railAt(s, 40, null), 40);
  assert.ok(Math.abs(railAt(s, most, null) - most) < 1);
  assert.equal(railAt(s, s.over.total + 5, 0), 0);
  assert.equal(railAt(s, s.over.total + 9000, 9), most);
});
test("區比較少的時候一格不會拉得太高；沒有區也不會壞掉", () => {
  assert.ok(shapeOf(PHONE, TEN.slice(0, 4)).rail.row <= 96);
  assert.ok(shapeOf(PHONE, []).rail.row > 0);
  assert.deepEqual(chaptersOf(shapeOf(PHONE, []), []), { tops: [], heights: [], rest: PHONE.height });
});
test("捲到哪一區：第一個畫面沒有標籤，一區的最後一段開始往下一區走，最後一區停得住", () => {
  const s = shapeOf(PHONE, TEN);
  const zones = [zone(8), zone(14), zone(5), { tiles: [tile(0, "link")] }];
  const c = chaptersOf(s, zones);
  assert.equal(c.tops[0], s.over.total);
  assert.equal(c.tops[1], c.tops[0]! + chapterHeight(s, zones[0]!.tiles));
  assert.equal(zoneAt(c, 0, s.view), null);
  c.tops.forEach((y, i) => assert.equal(zoneAt(c, y, s.view), i, `第 ${i} 區的開頭`));
  const mid = zoneAt(c, c.tops[1]! - 20, s.view)!;
  assert.ok(mid > 0.5 && mid < 1);
  assert.equal(zoneAt(c, c.tops[0]! + 40, s.view), 0);
  assert.equal(zoneAt(c, 99999, s.view), 3);
  let last = -1;
  for (let y = c.tops[0]!; y < c.tops[3]! + 50; y += 7) {
    const at = zoneAt(c, y, s.view)!;
    assert.ok(at >= last - 1e-9, "往下捲，標籤只會往下走");
    last = at;
  }
  assert.ok(c.heights[3]! + c.rest >= s.view, "最後一區捲得到最上面");
});
test("平板、電腦：最長的名稱一行放得下，右邊至少三欄", () => {
  for (const r of [room(820, 980, 1.1, true), room(948, 640, 1.1, true), room(1208, 776, 1, true)]) {
    const s = shapeOf(r, TEN);
    assert.ok(s.rail.w - s.rail.icon - 44 - s.rail.note * 2.8 >= s.rail.name * 6);
    assert.ok(s.cell.cols >= 3 && s.over.n >= 4);
  }
});
test("資料更新多了幾格、手機轉方向：停在同一區、同一格；那一區不見了就不動", () => {
  const keys = ["courses", "centers", "files"];
  const put = (r: Room, zones: { tiles: MenuTile[] }[], names = keys): Placed => {
    const shape = shapeOf(r, names);
    return { shape, tops: chaptersOf(shape, zones), keys: names };
  };
  const was = put(PHONE, [zone(8), zone(14), zone(5)]);
  const y = was.tops.tops[1]! + 200;
  assert.equal(sameSpot(was, was, y), y);
  const more = put(PHONE, [zone(12), zone(14), zone(5)]);
  assert.equal(sameSpot(was, more, y), more.tops.tops[1]! + 200, "前面多了兩排，看的還是同一格");
  const turned = put(room(844, 200, 1, true), [zone(8), zone(14), zone(5)]);
  const to = sameSpot(was, turned, y);
  assert.ok(to >= turned.tops.tops[1]! && to < turned.tops.tops[2]!);
  assert.equal(sameSpot(was, put(PHONE, [zone(8), zone(5)], ["courses", "files"]), y), y);
  assert.equal(sameSpot(was, more, 40), 40);
});
test("長清單只畫附近的幾排", () => {
  const near = (top: number, rows: number, y: number, from: number | null = null) => rowsNear(top, 100, rows, ...windowAt(y, 600, from));
  assert.deepEqual(near(1000, 50, 1000), [0, 12]);
  assert.deepEqual(near(1000, 50, 3000), [14, 32]);
  assert.deepEqual(near(1000, 5, 90000), [5, 5]);
  assert.deepEqual(near(9000, 5, 0), [0, 0]);
  // 自己捲過去的時候只畫路上看得到的。
  assert.deepEqual(near(1000, 50, 3000, 2500), [15, 26]);
  assert.deepEqual(near(1000, 50, 3000, 3500), [20, 31]);
});
test("繳作業、還讀不到的雲端頻道是一張寬卡", () => {
  assert.ok(isWide([]) && isWide([tile(0, "link")]));
  assert.ok(!isWide([tile(0)]));
});
test("抽卡的光：停在要停的那一區，至少走一圈多，越走越慢，三秒內結束", () => {
  for (let from = 0; from < 10; from++)
    for (let to = 0; to < 10; to++) {
      const s = lampSteps(10, from, to);
      assert.equal((from + s.length) % 10, to);
      assert.ok(s.length >= 14 && s.length < 24);
      assert.ok(s.every((x, i) => !i || x >= s[i - 1]!));
      assert.ok(s.reduce((a, b) => a + b, 0) < 3000);
    }
});
test("按住偷看：手指在哪一列", () => {
  const boxes = [{ x: 20, y: 300, w: 300, h: 88 }, { x: 20, y: 396, w: 300, h: 88 }];
  assert.equal(rowUnder(310, 50, boxes), 0);
  assert.equal(rowUnder(400, 50, boxes), 1);
  assert.equal(rowUnder(392, 50, boxes), -1);
  assert.equal(rowUnder(310, 5, boxes), -1);
});
test("網址上打開的那一格：一打開頁面就先拿，亂寫的不拿", () => {
  assert.equal(insideOf("series:s-1"), "/find/in?kind=series&id=s-1");
  assert.equal(insideOf("album:活動 照片"), `/find/in?kind=album&id=${encodeURIComponent("活動 照片")}`);
  for (const bad of [null, "", "series", "series:", ":x", "course:1", "constructor:1"]) assert.equal(insideOf(bad), null);
});
