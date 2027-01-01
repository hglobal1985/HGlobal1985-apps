/** 過年的慶祝：按讚飄愛心和花瓣、澆水灑梅花、看完一堂掉紅包、整門課看完滿天紅包金箔加鞭炮紙、拿到徽章一圈銅錢。 */
import type { Cheer } from "../../../kit/src/skin/types.ts";

export const cheer: Cheer = (kind, at) =>
  void Promise.all([import("../../../kit/src/skin/burst"), import("../../../kit/src/skin/bits.ts"), import("../bits.ts")])
    .then(([{ burst, rain }, { HEART, STAR }, { COIN_BIT, GOLD_BIT, PETAL, PLUM, PLUM_RED, RED_BIT, RED_PACKET }]) => {
      const petal = (color: string, size = 14) => ({ svg: PETAL, size, color });
      if (kind === "like") return burst({ at, bits: [{ svg: HEART, size: 20 }, petal("#E2455A"), { svg: GOLD_BIT, size: 11 }], n: 14 });
      if (kind === "water") return rain({ bits: [{ svg: PLUM, size: 20 }, { svg: PLUM_RED, size: 17 }, petal("#F08CA4")], n: 26 });
      if (kind === "badge") return burst({ bits: [{ svg: STAR, size: 26 }, { svg: COIN_BIT, size: 20 }, { svg: PLUM_RED, size: 20 }], n: 26, reach: 210, ms: 1700 });
      const all = kind === "course";
      rain({ bits: [{ svg: RED_PACKET, size: 26 }, { svg: GOLD_BIT, size: 12 }, { svg: COIN_BIT, size: 17 }, { svg: PLUM, size: 18 }, { svg: RED_BIT, size: 10 }], n: all ? 54 : 26 });
      if (all && typeof innerWidth === "number") for (const k of [0.12, 0.88]) burst({ at: { x: innerWidth * k, y: innerHeight * 0.3 }, bits: [{ svg: RED_BIT, size: 11 }, { svg: GOLD_BIT, size: 10 }], n: 18, reach: 150, fall: 160, ms: 1500 });
    })
    .catch(() => undefined);
