/** 慶祝：按讚飄愛心、澆水灑一把、看完一堂和整門課灑滿畫面、拿到徽章一圈。灑的都是那一款自己的小東西。 */
import type { Cheer } from "../../../kit/src/skin/types.ts";
import type { Scenic } from "../spec.ts";

export const cheerOf = (x: Scenic): Cheer => (kind, at) =>
  void Promise.all([import("../../../kit/src/skin/burst"), import("../../../kit/src/skin/bits.ts")])
    .then(([{ burst, rain }, { HEART, STAR }]) => {
      const own = x.bits.map((svg, i) => ({ svg, size: i % 2 ? 18 : 26 }));
      if (kind === "like") return burst({ at, bits: [{ svg: HEART, size: 20 }, ...own.map((b) => ({ ...b, size: 16 }))], n: 14 });
      if (kind === "water") return burst({ at, bits: own, n: 20, reach: 150, ms: 1500 });
      if (kind === "badge") return burst({ bits: [{ svg: STAR, size: 26 }, ...own], n: 26, reach: 210, ms: 1700 });
      rain({ bits: own, n: kind === "course" ? 64 : 30, ms: kind === "course" ? 3200 : 2600 });
      if (kind === "course") burst({ bits: [{ svg: STAR, size: 24 }, ...own], n: 26, reach: 230, ms: 1900 });
    })
    .catch(() => undefined);
