/** 經典校園：現在行動大學的長相（同樣的綠、米白底、白卡片、黃色選中鈕），版面整理過、會動。也是所有佈景的退路。 */
import { hello } from "../../../../shared/src/hello.ts";
import { SITE_LOOK } from "../../theme/theme.tsx";
import { lazyPart } from "../../ui/lazy.tsx";
import type { Skin } from "../types.ts";
import { cheer } from "./cheer.ts";
import { Nav } from "./nav.tsx";

export const classic: Skin = {
  id: "classic",
  name: "經典校園",
  kind: "default",
  slogan: "現在的行動大學，同樣的綠和黃，版面整理過、會動。",
  look: SITE_LOOK,
  parts: {
    nav: Nav,
    gate: lazyPart(() => import("./gate")),
    pass: lazyPart(() => import("./pass")),
    home: lazyPart(() => import("./home")),
    today: lazyPart(() => import("./today")),
    continue: lazyPart(() => import("./continue")),
    route: lazyPart(() => import("./route")),
    player: lazyPart(() => import("./player")),
    reels: lazyPart(() => import("./reels")),
    profile: lazyPart(() => import("./profile")),
  },
  page: { push: { from: { y: 46, opacity: 0 } }, tab: (dir) => ({ from: { x: 46 * dir, opacity: 0 } }), ms: 460, ease: "cubic-bezier(.3,1.35,.45,1)" },
  cheer,
  say: {
    hello,
    slogan: "寰宇行動大學",
    water: "澆水簽到",
    watered: "今天澆過了",
    lessonDone: "這一堂看完了",
    courseDone: "整門課都看完了，好厲害",
    emptyList: "這裡還沒有東西",
    gateTitle: "歡迎來上學",
    gateSub: "寰宇行動大學",
  },
  sound: {
    // 樣品定下來的幾個聲音（杜杜龍聽過的）。
    tap: [{ from: 520, to: 700, len: 0.06, gain: 0.05 }],
    open: [{ from: 440, to: 660, len: 0.1, gain: 0.05 }],
    close: [{ from: 620, to: 430, len: 0.09, gain: 0.04 }],
    like: [
      { from: 660, to: 990, len: 0.12, gain: 0.08 },
      { from: 1320, at: 0.07, len: 0.12, gain: 0.04 },
    ],
    done: [523, 659, 784, 1047].map((from, i) => ({ from, at: i * 0.09, len: 0.22, type: "triangle" as const, gain: 0.1 })),
    error: [{ from: 300, to: 220, len: 0.16, gain: 0.06 }],
  },
  music: [
    { id: "c1", title: "晨光走廊", song: "corridor" },
    { id: "c2", title: "操場微風", song: "breeze" },
    { id: "c3", title: "放學鐘聲", song: "bell" },
  ],
  inapp: "classic",
};
