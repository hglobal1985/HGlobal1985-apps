/** 台北 101 煙火夜：元旦跨年專用。山坡上的人一起看 101 放煙火，按鈕會奏「清晨」。版面、功能和經典校園一樣，只換長相、動畫、聲音。 */
import { hello } from "../../../shared/src/hello.ts";
import { musicUrl, ownMusic } from "../../../shared/src/music.ts";
import { NYE_COLORS as X } from "../colors.ts";
import { SITE_LOOK } from "../../../kit/src/theme/theme.tsx";
import { lazyPart } from "../../../kit/src/ui/lazy.tsx";
import type { Skin } from "../../../kit/src/skin/types.ts";
import { cheer } from "./cheer.ts";
import "./dress";
import { Air } from "./layer.tsx";
import { NyeNav } from "./nav.tsx";
import { SOUND, TUNE } from "./sounds.ts";
import { TRIMS } from "./trims.tsx";

const nye: Skin = {
  id: "nye",
  name: "台北 101 煙火夜",
  kind: "holiday",
  slogan: "在山坡上看 101 放煙火：點一下天空就多一朵，按鈕會奏「清晨」。",
  look: { ...SITE_LOOK, key: "nye", light: X.light, dark: X.dark, alarm: X.alarm, card: { ...SITE_LOOK.card, radius: 20 }, trim: TRIMS },
  parts: {
    nav: NyeNav,
    gate: lazyPart(() => import("./gate")),
    pass: lazyPart(() => import("./pass")),
    home: lazyPart(() => import("./home")),
    today: lazyPart(() => import("./today")),
    route: lazyPart(() => import("./route")),
    player: lazyPart(() => import("./player")),
    // 短影音以順暢為第一：四周不放東西，只有分頁列換裝（../stage.ts）。
    reels: lazyPart(() => import("../../../kit/src/skin/classic/reels")),
    profile: lazyPart(() => import("./profile")),
  },
  page: { push: { from: { y: 40, scale: 0.94, opacity: 0 } }, tab: (dir) => ({ from: { x: 56 * dir, scale: 0.97, opacity: 0 } }), ms: 460, ease: "cubic-bezier(.2,1.2,.35,1)" },
  cheer,
  say: {
    hello,
    water: "澆水簽到",
    watered: "煙火放好了",
    lessonDone: "這一堂看完了，拉一個彩炮",
    courseDone: "整門課都看完了，滿天煙火都是你的",
    emptyList: "這裡還沒有東西，煙火還在準備",
    gateTitle: "新年快樂",
    gateSub: "寰宇行動大學",
  },
  sound: SOUND,
  tune: TUNE,
  music: ownMusic("nye").map(({ id, title, key }) => ({ id, title, ...(key ? { url: musicUrl(key) } : {}) })),
  layer: Air,
  inapp: "nye",
};
export default nye;
