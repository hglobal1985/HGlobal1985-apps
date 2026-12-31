/** 頭像輪播的小計算（畫面在 faces.web.tsx，測試看 tests/faces.test.ts）。 */

/** 全站每張人物照停多久（杜杜龍 2026-12-31：全部統一 1 秒）。 */
export const FACE_MS = 1000;

/** 同一張照片會有好幾種寬度的網址：用照片自己的鑰匙認。 */
export const keyOf = (url: string): string => /[?&]k=([^&]+)/.exec(url)?.[1] ?? url.split("?")[0]!;

/** 每一張照片 → 他那一組。 */
export const groupsOf = (list: readonly (readonly string[])[]): Map<string, readonly string[]> => new Map(list.flatMap((g) => g.map((u): [string, readonly string[]] => [keyOf(u), g])));

/** 洗牌輪著來：每一張都輪得到，不會連著兩次同一張。bag＝這一輪還沒換到的。 */
export function nextOf(bag: number[], n: number, now: number, rnd: () => number = Math.random): number {
  if (!bag.length) {
    for (let i = 0; i < n; i++) if (i !== now) bag.push(i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
  }
  return bag.pop()!;
}

/** 每一組現在正在看哪一張（點頭像要放大的就是那一張）：第一張的鑰匙 → 第幾張。 */
export const faceNow = new Map<string, number>();
