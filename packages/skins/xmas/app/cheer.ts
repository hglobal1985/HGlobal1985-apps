/** 耶誕的慶祝：按讚飄愛心和雪花、澆水下小雪、看完一堂掉禮物、整門課看完聖誕老人飛過去、拿到徽章響金鈴。 */
import type { Cheer } from "../../../kit/src/skin/types.ts";

export const cheer: Cheer = (kind, at) =>
  void Promise.all([import("../../../kit/src/skin/burst"), import("../../../kit/src/skin/bits.ts"), import("../pics.ts")])
    .then(([{ burst, cross, rain }, { HEART, STAR }, { BELL, CANDY, FLAKE, GIFT, SLEIGH }]) => {
      const flake = { svg: FLAKE, size: 18, color: "#8FBBDB" };
      const star = { svg: STAR, size: 22 };
      const gift = { svg: GIFT, size: 26 };
      if (kind === "like") return burst({ at, bits: [{ svg: HEART, size: 20 }, flake], n: 14 });
      if (kind === "water") return burst({ at, bits: [flake, star, flake, gift], n: 22, reach: 150, ms: 1400 });
      if (kind === "badge") return burst({ bits: [{ svg: BELL, size: 28 }, star, star], n: 26, reach: 210, ms: 1700 });
      rain({ bits: [gift, flake, { svg: CANDY, size: 24 }, star, flake], n: kind === "course" ? 54 : 26 });
      if (kind === "course") cross({ svg: SLEIGH, w: 256, h: 75, top: 0.24, ms: 4600 });
    })
    .catch(() => undefined);
