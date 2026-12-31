/** 找課的版面計算：每一區一次看完、左右對齊、封面緊密、相鄰的顏色差很多、隨機挑封面、捲到哪一區、只畫附近、抽卡的光、網址上打開的那一格。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineWidth } from "../../../packages/kit/src/ui/fit-line.ts";
import type { MenuTile } from "../../../packages/shared/src/walk/find.ts";
import { mix } from "../../../packages/kit/src/theme/mix.ts";
import { dark, light, tints } from "../../../packages/kit/src/theme/tokens.ts";
import { insideOf } from "../../../packages/shared/src/first/walk.ts";
import { HEAD_LABEL, HEADS } from "../../../packages/shared/src/gate.ts";
import { HEAD_LOOK, headOf } from "../src/features/find/looks.ts";
import { brandLines, centerName, chaptersOf, checker, hasNote, isWide, lampSteps, mixed, oneLine, railAt, rowTops, rowsNear, rowUnder, sameSpot, shelfOf, shapeOf, threeOf, windowAt, zoneAt, type Placed, type Room } from "../src/features/find/menu-shape.ts";

const tile = (i: number, more: Partial<MenuTile> = {}): MenuTile => ({ kind: "series", id: String(i), path: "/x", title: "示範", pic: null, logo: false, tint: "", on: null, note: "", ...more });
const zone = (n: number) => ({ tiles: Array.from({ length: n }, (_, i) => tile(i)) });
const room = (width: number, height: number, k = 1, large = false): Room => ({ width, height, large, big: k >= 1.4, fs: (n) => n * k, sz: (n) => n * Math.min(k, 1.5), em: lineWidth });
const PHONE = room(390, 610);
/** 相簿平常不放進找課（後台打開才有）。 */
const EIGHT = HEADS.filter((k) => k !== "albums").map((k) => HEAD_LABEL[k]);

test("第一個畫面：每一區剛好排滿、不用捲，封面上下只隔幾點", () => {
  assert.deepEqual(EIGHT, ["寰宇明星", "寰宇課程", "教育中心", "安麗資源", "安麗品牌", "食譜", "檔案下載", "LINE頻道"]);
  for (const r of [room(390, 610), room(360, 540), room(320, 380), room(390, 487), room(430, 700), room(820, 980, 1.6, true), room(1180, 640, 1.1, true), room(1208, 730, 1, true)]) {
    const s = shapeOf(r, EIGHT);
    const say = `${r.width}×${r.height}`;
    assert.ok(s.rail.fits, `${say} 左邊放得下每一區`);
    assert.ok(s.over.n >= (r.large ? 4 : 3) && s.over.n * s.over.w + (s.over.n - 1) * s.over.gap + s.over.pad * 2 <= s.pane + 0.5);
    assert.ok(s.over.h <= s.rail.row - 4, "封面不會高過左邊那一格");
    assert.ok(s.rail.row - s.over.h <= s.over.gap + 6, `${say} 兩排封面之間空太多：${Math.round(s.rail.row - s.over.h)}`);
    assert.equal(s.over.total, s.rail.total, "左右一樣高才對得齊");
  }
});
test("左邊只有圖示和四個字：手機 76～84 寬、名稱一行放得下，平板、電腦也不佔地方", () => {
  const s = shapeOf(room(390, 610), EIGHT);
  assert.ok(s.rail.w >= 76 && s.rail.w <= 84, String(s.rail.w));
  assert.ok(EIGHT.every((t) => lineWidth(t) * s.rail.name <= s.rail.w - 4));
  assert.ok(shapeOf(room(320, 380), EIGHT).rail.w <= 80);
  assert.ok(shapeOf(room(820, 980, 1.6, true), EIGHT).rail.w <= 820 * 0.2);
  assert.ok(shapeOf(room(1208, 730, 1, true), EIGHT).rail.w <= 120);
  // 平板、電腦的視窗很矮：改成橫的一列，還是看得完。
  assert.equal(shapeOf(room(1180, 400, 1, true), EIGHT).rail.look, "side");
});
/** 色相 0～360、兩個色相差幾度、兩個顏色的明暗對比。 */
const parts = (c: string): number[] => (c.startsWith("#") ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g)!.map(Number));
function hueOf(c: string): number {
  const [r, g, b] = parts(c) as [number, number, number];
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const h = hi === r ? (g - b) / (hi - lo) : hi === g ? 2 + (b - r) / (hi - lo) : 4 + (r - g) / (hi - lo);
  return (h * 60 + 360) % 360;
}
const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const bright = (c: string): number => parts(c).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string): number => {
  const [x, y] = [bright(a), bright(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
test("上下相鄰的兩區顏色差很多，淺色、深色都看得清楚", () => {
  for (const k of [0, 1] as const) {
    const inks = HEADS.map((key) => {
      const own = HEAD_LOOK[key].tint;
      // 分區的顏色固定，不可以跟著佈景的主色（main）換。
      if (own === "main") throw new Error(HEAD_LABEL[key]);
      return tints[own][k];
    });
    const base = [light, dark][k]!;
    for (let i = 1; i < inks.length; i++) {
      const gap = apart(hueOf(inks[i - 1]!), hueOf(inks[i]!));
      assert.ok(gap >= 75, `${HEAD_LABEL[HEADS[i - 1]!]} 和 ${HEAD_LABEL[HEADS[i]!]} 的顏色太像（只差 ${Math.round(gap)} 度）`);
    }
    // 章名是同色系的淡底上面放那一區的顏色；圖示、「全部」鈕是填滿的底上面挖空。
    for (const ink of inks) {
      assert.ok(contrast(ink, mix(base.background, ink, 0.16)) >= 3.4, `${ink} 當標題看不清楚`);
      assert.ok(contrast(ink, k ? base.background : base.textOnAccent) >= 4.5, `${ink} 當底色看不清楚`);
    }
  }
  assert.equal(new Set(HEADS.map((key) => HEAD_LOOK[key].tint)).size, HEADS.length, "一區一個顏色");
});
test("已經拿掉的分區、亂寫的都不認得", () => {
  assert.equal(headOf("people"), "people");
  for (const bad of ["mine", "homework", "constructor", "", undefined]) assert.equal(headOf(bad), undefined);
});
test("字放大到 220%：名稱還是一行、每一區一次看得到；後台改成很長的名稱才排兩行，放不下就左邊自己捲", () => {
  for (const width of [390, 320]) {
    const s = shapeOf(room(width, 487, 2.2), EIGHT);
    assert.deepEqual([s.rail.lines, s.rail.fits, s.cell.cols], [1, true, 1]);
    assert.ok(s.rail.name >= (width - 104 > 260 ? 23 : 18) && s.rail.row >= s.rail.name * 1.25 + s.rail.chip + 4);
    assert.ok(s.rail.w <= 104 && s.pane >= width - 104);
    const long = shapeOf(room(width, 487, 2.2), ["寰宇教育中心與總部", ...EIGHT.slice(1)]);
    assert.ok(long.rail.lines === 2 && !long.rail.fits && long.rail.row >= long.rail.name * 2.5 + 20);
    // 兩邊一起走，右邊離開第一個畫面以後，左邊讓目前那一區看得到。
    const most = long.rail.total - long.view;
    assert.equal(railAt(long, 40, null), 40);
    assert.ok(Math.abs(railAt(long, most, null) - most) < 1);
    assert.equal(railAt(long, long.over.total + 5, 0), 0);
    assert.equal(railAt(long, long.over.total + 9000, 7), most);
  }
});
test("第一個畫面的封面：有真封面的優先，同一個種子挑到的一樣，換一個種子就換一批；下面每一區的順序不動", () => {
  const pic = { src: "/a.webp", ratio: 16 / 9 };
  const tiles = Array.from({ length: 30 }, (_, i) => tile(i, i % 3 ? { pic } : {}));
  const ids = (list: MenuTile[]) => list.map((t) => t.id);
  const one = mixed(tiles, 4, 7);
  assert.equal(one.length, 4);
  assert.ok(one.every((t) => t.pic));
  assert.deepEqual(ids(mixed(tiles, 4, 7)), ids(one));
  assert.deepEqual(ids(tiles), tiles.map((_, i) => String(i)), "原本的清單不可以被動到");
  const seen = new Set(Array.from({ length: 40 }, (_, seed) => ids(mixed(tiles, 4, seed + 1))).flat());
  assert.ok(seen.size >= 18, "二十張有封面的都有機會");
  // 多了幾格、少了別的格子：原本挑到的不會大搬風。
  assert.deepEqual(ids(mixed(tiles.filter((t) => t.id !== "0"), 4, 7)), ids(one));
  assert.equal(mixed([tile(1), tile(2, { pic })], 4, 9)[0]!.id, "2", "真封面不夠才放文字封面");
  assert.deepEqual(mixed([], 4, 9), []);
});
test("往下滑的格子：一排都只有一行名稱、都沒有小字，就不留那幾行的空位", () => {
  const s = shapeOf(PHONE, EIGHT);
  const long = "這是一個很長很長要排兩行的名稱";
  const { cover, name, note, down } = s.cell;
  const tall = (list: MenuTile[]) => rowTops(s, list).at(-1)!;
  assert.equal(tall([tile(0), tile(1)]), cover + 5 + name + down);
  assert.equal(tall([tile(0), tile(1, { kind: "person", who: { badge: null, rank: "", jobs: ["室內設計師"] } })]), cover + 5 + name + note + down);
  assert.equal(tall([tile(0, { title: long }), tile(1, { kind: "person", who: { badge: null, rank: "", jobs: ["室內設計師"] } })]), cover + 5 + name * 2 + note + down);
  assert.ok(down <= 12, "兩排之間只留必要的距離");
  assert.deepEqual(rowTops(s, []), [0]);
});
test("區比較少的時候一格不會拉得太高；沒有區也不會壞掉", () => {
  assert.ok(shapeOf(PHONE, EIGHT.slice(0, 4)).rail.row <= 104);
  assert.ok(shapeOf(PHONE, []).rail.row > 0);
  assert.deepEqual(chaptersOf(shapeOf(PHONE, []), []), { tops: [], heights: [], rows: [], rest: PHONE.height });
});
test("捲到哪一區：第一個畫面沒有標籤，一區的最後一段開始往下一區走，最後一區停得住", () => {
  const s = shapeOf(PHONE, EIGHT);
  const zones = [zone(8), zone(14), zone(5), { tiles: [] }];
  const c = chaptersOf(s, zones);
  assert.equal(c.tops[0], s.over.total);
  assert.equal(c.tops[1], c.tops[0]! + c.heights[0]!);
  assert.ok(Math.abs(c.heights[0]! - s.head - rowTops(s, zones[0]!.tiles).at(-1)!) <= 12);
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
test("平板、電腦：往下滑至少三欄", () => {
  for (const r of [room(820, 980, 1.1, true), room(948, 640, 1.1, true), room(1208, 776, 1, true)]) assert.ok(shapeOf(r, EIGHT).cell.cols >= 3);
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
  const near = (top: number, rows: number, y: number, from: number | null = null) => rowsNear(top, Array.from({ length: rows + 1 }, (_, i) => i * 100), ...windowAt(y, 600, from));
  assert.deepEqual(near(1000, 50, 1000), [0, 12]);
  assert.deepEqual(near(1000, 50, 3000), [14, 32]);
  assert.deepEqual(near(1000, 5, 90000), [5, 5]);
  assert.deepEqual(near(9000, 5, 0), [0, 0]);
  // 自己捲過去的時候只畫路上看得到的。
  assert.deepEqual(near(1000, 50, 3000, 2500), [15, 26]);
  assert.deepEqual(near(1000, 50, 3000, 3500), [20, 31]);
});
test("還沒有內容、還讀不到的那一區是一張寬卡", () => {
  assert.ok(isWide([]) && !isWide([tile(0)]));
});
test("抽卡的光：停在要停的那一區，至少走一圈多，越走越慢，三秒內結束", () => {
  for (let from = 0; from < 8; from++)
    for (let to = 0; to < 8; to++) {
      const s = lampSteps(8, from, to);
      assert.equal((from + s.length) % 8, to);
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
  assert.equal(insideOf("course:1"), "/find/in?kind=course&id=1", "課程也在原地打開");
  assert.equal(insideOf("person:abc"), "/find/in?kind=person&id=abc");
  assert.equal(insideOf("album:活動 照片"), `/find/in?kind=album&id=${encodeURIComponent("活動 照片")}`);
  for (const bad of [null, "", "series", "series:", ":x", "constructor:1"]) assert.equal(insideOf(bad), null);
});
test("寰宇明星：每次進來順序都換，創辦人永遠第一個；圓形大頭照整個放得下", () => {
  const who = { badge: null, rank: "", jobs: [] };
  const stars = Array.from({ length: 40 }, (_, i) => tile(i, { kind: "person", who: i === 25 ? { ...who, first: true } : who }));
  const orders = [1, 2, 3, 4, 5].map((seed) => mixed(stars, stars.length, seed).map((t) => t.id));
  assert.ok(orders.every((x) => x[0] === "25" && new Set(x).size === 40));
  assert.equal(new Set(orders.map((x) => x.join())).size, 5);
  assert.ok([1, 2, 3].every((seed) => mixed(stars, 3, seed)[0]!.id === "25"), "第一個畫面那一排也是");
  for (const r of [PHONE, room(320, 380, 2.2), room(820, 980, 1, true)]) {
    const s = shapeOf(r, EIGHT);
    assert.ok(s.cell.face <= s.cell.w && rowTops(s, stars)[1]! > s.cell.face + s.cell.name);
  }
});

test("找課的格子只寫名稱：數量、點閱、訂閱都不寫；只有寰宇明星多一行傳統職業", () => {
  const who = (jobs: string[]) => ({ badge: null, rank: "", jobs });
  assert.equal(hasNote(tile(1, { note: "3 門課", follows: 3, views: 99, followed: true })), false);
  assert.equal(hasNote(tile(1, { kind: "person", who: who([]), followed: true })), false);
  assert.equal(hasNote(tile(1, { kind: "person", who: who(["室內設計師"]) })), true);
});

test("寰宇明星：沒有大頭照的排最後面，第一個畫面那一排不放", () => {
  const who = { badge: null, rank: "", jobs: [] };
  const tiles = Array.from({ length: 12 }, (_, i) => tile(i, { kind: "person", who, ...(i % 2 ? { pic: { src: "/a.jpg", ratio: 1 } } : {}) }));
  for (const seed of [1, 2, 3]) assert.deepEqual(mixed(tiles, 12, seed).map((t) => !!t.pic), Array.from({ length: 12 }, (_, i) => i < 6));
  assert.equal(shelfOf(tiles).length, 6);
  assert.ok(shelfOf(tiles).every((t) => t.pic));
  const books = [tile(1), tile(2)];
  assert.equal(shelfOf(books), books, "課程沒有封面照樣放");
});

test("教育中心：自己的中心永遠第一個，其他每次進來換順序；名稱固定一行，放不下拿掉「中心」", () => {
  const centers = Array.from({ length: 12 }, (_, i) => tile(i, { kind: "center", ...(i === 7 ? { mine: true as const } : {}) }));
  const orders = [1, 2, 3, 4, 5].map((seed) => mixed(centers, centers.length, seed).map((t) => t.id));
  assert.ok(orders.every((x) => x[0] === "7"));
  assert.equal(new Set(orders.map((x) => x.join())).size, 5);
  assert.equal(mixed(centers, 3, 3)[0]!.id, "7", "第一個畫面那一排也是");
  const s = shapeOf(PHONE, EIGHT);
  assert.equal(centerName(s.cell, "示範中心"), "示範中心");
  assert.equal(centerName(s.cell, "示範示範示範示範中心"), "示範示範示範示範");
  assert.ok(oneLine(s.cell, tile(1, { kind: "center", title: "示範示範示範示範中心", followed: true })), "固定一行");
});

test("教育中心的封面：相簿照片任選三張輪流放，同一次瀏覽固定同三張", () => {
  const pics = Array.from({ length: 8 }, (_, i) => ({ src: `/p${i}.jpg`, ratio: 1.5 }));
  const t = tile(1, { kind: "center", pics, pic: pics[0]! });
  const a = threeOf(t, 3);
  assert.equal(a.pics!.length, 3);
  assert.equal(a.pic, a.pics![0]);
  assert.deepEqual(threeOf(t, 3), a);
  assert.ok(new Set(Array.from({ length: 20 }, (_, seed) => threeOf(t, seed).pics!.map((p) => p.src).join())).size > 1);
  assert.equal(threeOf(tile(2), 3).pics, undefined);
});

test("安麗品牌的兩種紫色照棋盤交錯：上下左右一定不同", () => {
  for (const cols of [1, 2, 3, 7]) for (let r = 0; r < 5; r++) for (let q = 0; q < cols; q++) {
    if (q + 1 < cols) assert.notEqual(checker(r, q), checker(r, q + 1));
    assert.notEqual(checker(r, q), checker(r + 1, q));
  }
});

test("安麗品牌：名稱分兩行，第一行中文、第二行英文；希望工場、真食力照原樣", () => {
  assert.deepEqual(brandLines("紐崔萊 Nutrilite"), ["紐崔萊", "Nutrilite"]);
  assert.deepEqual(brandLines("鍋具 iCook & Amway Queen"), ["鍋具", "iCook & Amway Queen"]);
  assert.deepEqual(brandLines("運動營養 XS ENERGY"), ["運動營養", "XS ENERGY"]);
  for (const x of ["R&J 真食力", "安麗希望工場慈善基金會 HOPE MAKER", "只有中文", "English Only"]) assert.equal(brandLines(x), null);
  const s = shapeOf(PHONE, EIGHT);
  assert.equal(oneLine(s.cell, tile(1, { kind: "brand", title: "雅姿 Artistry" })), false);
  assert.equal(oneLine(s.cell, tile(1, { kind: "series", title: "雅姿 Artistry" })), s.cell.one("雅姿 Artistry"));
  assert.equal(oneLine(s.cell, tile(1, { kind: "tag", brand: true, title: "雅姿 Artistry" })), false, "檔案下載的品牌分類也分兩行");
});
