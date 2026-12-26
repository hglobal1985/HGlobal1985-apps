/** YouTube 的外框怎麼擺：影片的大小位置要和沒加高時一樣，它自己的標題、標誌都要落在看得到的範圍外面（play/player/tube.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { BALL, fitBox, miniWidth, stageHeight } from "@/features/play/player/place.ts";
import { filmBox, trueRatio, TUBE, tubeSize } from "@/features/play/player/tube.ts";

const RATIOS = { "16:9": 16 / 9, "4:3": 4 / 3, 直式: 9 / 16, 寬銀幕: 2.35, 方形: 1 };
/** 播放器會遇到的每一種地方：頁面上那一格、橫放全螢幕、小視窗、小圓球、頻道卡片。 */
const page = (w: number, h: number, r: number) => ({ w, h: stageHeight(w, h, r) });
const PLACES: Record<string, (r: number) => { w: number; h: number }> = {
  "手機 390×844": (r) => page(390, 844, r),
  "小手機 320×568": (r) => page(320, 568, r),
  "手機橫放全螢幕 844×390": () => ({ w: 844, h: 390 }),
  "手機直拿全螢幕 390×844": () => ({ w: 390, h: 844 }),
  "iPad 直 820×1180": (r) => page(820, 1180, r),
  "iPad 橫 1180×820": (r) => page(1180, 820, r),
  "電腦 1440×900": (r) => page(1440, 900, r),
  "電腦全螢幕 2560×1080": () => ({ w: 2560, h: 1080 }),
  小視窗: () => ({ w: miniWidth(390), h: Math.round((miniWidth(390) * 9) / 16) }),
  小圓球: (r) => ({ w: BALL * Math.max(r, 1), h: BALL * Math.max(1, 1 / r) }),
};
/** YouTube 怎麼在外框裡擺影片：整支看得到、放正中間。 */
const inside = (f: { w: number; h: number }, r: number) => {
  const [w, h] = f.w / f.h > r ? [f.h * r, f.h] : [f.w, f.w / r];
  return { w, h, x: (f.w - w) / 2, y: (f.h - h) / 2 };
};

for (const [place, room] of Object.entries(PLACES))
  test(`${place}：影片不變大、不被切，YouTube 的標題和標誌都在外面`, () => {
    for (const [name, r] of Object.entries(RATIOS)) {
      const area = room(r);
      const { film, frame } = tubeSize(area, r);
      assert.deepEqual(film, fitBox(area.w, area.h, r), `${name}：看得到的範圍要和原本的影片一樣大`);
      const pad = (frame.h - film.h) / 2;
      const v = inside(frame, r);
      // 差一點以內（影片大小取整數）：和原本直接放進去的同一個大小、同一個位置。
      for (const [what, got, want] of [["寬", v.w, film.w], ["高", v.h, film.h], ["左邊", v.x, 0], ["上面", v.y - pad, 0]] as const) assert.ok(Math.abs(got - want) <= 1.2, `${name}：${what} ${got}，應該是 ${want}`);
      // 它的標題最低到 60 點、標誌最高到離底 60 點（量到的）。
      assert.ok(pad >= 60, `${name}：上下只多了 ${pad} 點，標題會露出來`);
    }
  });
test("樣式和算出來的是同一件事：上下各多留 72 點或三成半，左右不多留", () => {
  assert.equal(TUBE.top, "calc(-1 * max(72px, 35%))");
  assert.equal(TUBE.height, "calc(100% + 2 * max(72px, 35%))");
  assert.equal(TUBE.width, "100%");
  assert.equal(TUBE.pointerEvents, "none");
  assert.deepEqual([tubeSize({ w: 240, h: 135 }, 16 / 9).frame.h, Math.round(tubeSize({ w: 1440, h: 810 }, 16 / 9).frame.h)], [135 + 144, 1377]);
});
test("用百分比放的（頻道卡片、食譜）：和用點數算的一樣", () => {
  const [w, h] = [358, (358 * 9) / 16];
  for (const [name, r] of Object.entries(RATIOS)) {
    const b = filmBox(r);
    const [bw, bh, x, y] = [(parseFloat(b.width) * w) / 100, (parseFloat(b.height) * h) / 100, (parseFloat(b.left) * w) / 100, (parseFloat(b.top) * h) / 100];
    const f = fitBox(w, h, r);
    assert.ok(Math.abs(bw - f.w) < 1 && Math.abs(bh - f.h) < 1, `${name}：${bw}×${bh}`);
    assert.ok(Math.abs(x * 2 + bw - w) < 0.1 && Math.abs(y * 2 + bh - h) < 0.1, `${name}：要在正中間`);
  }
});
test("影片真正的比例：還沒播的時候 YouTube 一律說 16:9，不可以信", () => {
  assert.equal(trueRatio({ width: 390, height: 219.375 }, false), null);
  assert.equal(trueRatio({ width: 123.75, height: 220 }, true), 0.5625);
  assert.equal(trueRatio(undefined, true), null);
  assert.equal(trueRatio({ width: 0, height: 0 }, true), null);
  assert.equal(trueRatio({ width: 3000, height: 20 }, true), null);
});
