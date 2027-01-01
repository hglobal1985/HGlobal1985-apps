/** 跨年的慶祝：按讚飄愛心和星光、澆水放三朵煙火、看完一堂拉彩炮、整門課看完滿天煙火、拿到徽章一圈金光。 */
import type { Cheer } from "../../../kit/src/skin/types.ts";

export const cheer: Cheer = (kind, at) =>
  void Promise.all([import("../../../kit/src/skin/burst"), import("../../../kit/src/skin/bits.ts"), import("../pics.ts"), import("./shoot")])
    .then(([{ burst, rain }, { HEART, STAR }, { POPPER, RIBBON, SPARK }, { shoot }]) => {
      const spark = (color: string, size = 16) => ({ svg: SPARK, size, color });
      const ribbon = (color: string) => ({ svg: RIBBON, size: 20, color });
      const w = typeof innerWidth === "number" ? innerWidth : 390;
      const h = typeof innerHeight === "number" ? innerHeight : 844;
      const sky = (n: number) => shoot(Array.from({ length: n }, (_, i) => ({ x: w * [0.5, 0.2, 0.8, 0.34, 0.68, 0.12, 0.9, 0.5][i % 8]!, y: h * [0.24, 0.3, 0.27, 0.44, 0.42, 0.18, 0.16, 0.36][i % 8]!, size: Math.min(w, 620) * [0.56, 0.38, 0.4, 0.34, 0.36, 0.3, 0.3, 0.44][i % 8]!, late: i * 190 })));
      if (kind === "like") return burst({ at, bits: [{ svg: HEART, size: 20 }, spark("#E0A21B"), spark("#E2548A", 13)], n: 14 });
      if (kind === "water") return sky(3);
      if (kind === "badge") return burst({ bits: [{ svg: STAR, size: 26 }, spark("#FFC94D", 22), spark("#8FE8FF")], n: 26, reach: 210, ms: 1700 });
      rain({ bits: [ribbon("#FFC94D"), ribbon("#F0719B"), ribbon("#56C4E0"), ribbon("#8B78E6"), { svg: POPPER, size: 26 }, spark("#FFC94D")], n: kind === "course" ? 54 : 26 });
      sky(kind === "course" ? 8 : 2);
    })
    .catch(() => undefined);
