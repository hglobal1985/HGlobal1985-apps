/** 賀新年：農曆年專用。三隻小羊舉金龍、舞獅、鞭炮、燈籠，按鈕會奏《恭喜恭喜》。版面、功能和經典校園一樣，只換長相、動畫、聲音。 */
import { hello } from "../../../shared/src/hello.ts";
import { musicUrl, ownMusic } from "../../../shared/src/music.ts";
import { CNY_COLORS as X } from "../colors.ts";
import { SITE_LOOK } from "../../../kit/src/theme/theme.tsx";
import { lazyPart } from "../../../kit/src/ui/lazy.tsx";
import type { Skin } from "../../../kit/src/skin/types.ts";
import { cheer } from "./cheer.ts";
import "./dress";
import { Air } from "./layer.tsx";
import { CnyNav } from "./nav.tsx";
import { SOUND, TUNE } from "./sounds.ts";
import { TRIMS } from "./trims.tsx";

const cny: Skin = {
  id: "cny",
  name: "賀新年",
  kind: "holiday",
  slogan: "三隻小羊舉著金龍來拜年：點獅子會吐紅包，按鈕會奏《恭喜恭喜》。",
  look: { ...SITE_LOOK, key: "cny", light: X.light, dark: X.dark, alarm: X.alarm, card: { ...SITE_LOOK.card, radius: 20 }, trim: TRIMS },
  parts: {
    nav: CnyNav,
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
    watered: "梅花開了",
    lessonDone: "這一堂看完了，小羊幫你拍拍手",
    courseDone: "整門課都看完了，三隻小羊幫你放鞭炮",
    emptyList: "這裡還沒有東西，小羊還在準備",
    gateTitle: "恭喜發財",
    gateSub: "寰宇行動大學",
  },
  sound: SOUND,
  tune: TUNE,
  music: ownMusic("cny").map(({ id, title, key }) => ({ id, title, ...(key ? { url: musicUrl(key) } : {}) })),
  layer: Air,
  inapp: "cny",
};
export default cny;
