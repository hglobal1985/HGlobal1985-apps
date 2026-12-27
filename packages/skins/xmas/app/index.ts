/** 雪夜耶誕：節日專用。下雪、燈串、聖誕老人和小火車，按鈕會奏耶誕鈴聲。版面、功能和經典校園一樣，只換長相、動畫、聲音。 */
import { hello } from "../../../shared/src/hello.ts";
import { ownMusic } from "../../../shared/src/music.ts";
import { XMAS_DARK, XMAS_LIGHT } from "../paint.ts";
import { SITE_LOOK } from "../../../kit/src/theme/theme.tsx";
import { lazyPart } from "../../../kit/src/ui/lazy.tsx";
import type { Skin } from "../../../kit/src/skin/types.ts";
import { cheer } from "./cheer.ts";
import "./dress";
import { Air } from "./layer.tsx";
import { XmasNav } from "./nav.tsx";
import { SOUND, TUNE } from "./sounds.ts";
import { XmasTree } from "./tree.tsx";
import { TRIMS } from "./trims.tsx";

const xmas: Skin = {
  id: "xmas",
  name: "雪夜耶誕",
  kind: "holiday",
  slogan: "下雪的耶誕夜：會飛的雪橇、一閃一閃的燈，按鈕會奏耶誕鈴聲。",
  look: { ...SITE_LOOK, key: "xmas", light: XMAS_LIGHT, dark: XMAS_DARK, card: { ...SITE_LOOK.card, radius: 20 }, trim: TRIMS },
  parts: {
    nav: XmasNav,
    gate: lazyPart(() => import("./gate")),
    pass: lazyPart(() => import("./pass")),
    home: lazyPart(() => import("./home")),
    today: lazyPart(() => import("./today")),
    continue: lazyPart(() => import("./continue")),
    route: lazyPart(() => import("./route")),
    player: lazyPart(() => import("./player")),
    // 短影音以順暢為第一：四周不放東西，只有分頁列和小瓢蟲換裝（apps/app/stage/view/skins.ts）。
    reels: lazyPart(() => import("../../../kit/src/skin/classic/reels")),
    profile: lazyPart(() => import("./profile")),
  },
  page: { push: { from: { y: 64, scale: 0.95, opacity: 0 } }, tab: (dir) => ({ from: { x: 64 * dir, scale: 0.97, opacity: 0 } }), ms: 520, ease: "cubic-bezier(.25,1.5,.4,1)" },
  cheer,
  say: {
    hello,
    slogan: "寰宇行動大學",
    water: "澆水簽到",
    watered: "今天澆過了",
    lessonDone: "這一堂看完了，拆一份禮物",
    courseDone: "整門課都看完了，這是最棒的耶誕禮物",
    emptyList: "這裡還沒有東西，雪人也在等",
    gateTitle: "耶誕快樂",
    gateSub: "寰宇行動大學",
  },
  sound: SOUND,
  tune: TUNE,
  music: ownMusic("xmas").map((x) => ({ id: x.id, title: x.title, song: x.song })),
  tree: XmasTree,
  layer: Air,
  inapp: "xmas",
};
export default xmas;
