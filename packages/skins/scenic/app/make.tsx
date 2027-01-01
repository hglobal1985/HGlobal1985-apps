/** 把一款風景款組起來：填好 spec（../spec.ts）、顏色、文案、樂器，其他都在這裡。版面、功能和經典校園一樣，只換長相、動畫、聲音。 */
import { hello } from "../../../shared/src/hello.ts";
import { musicUrl, ownMusic } from "../../../shared/src/music.ts";
import type { NavProps, PageMotion, Skin, SkinSay } from "../../../kit/src/skin/types.ts";
import { Nav, type NavDeco } from "../../../kit/src/skin/classic/nav.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import { SITE_LOOK, useTheme } from "../../../kit/src/theme/theme.tsx";
import { lazyPart } from "../../../kit/src/ui/lazy.tsx";
import { useMemo } from "react";
import type { SkinColors } from "../../palette.ts";
import type { Scenic } from "../spec.ts";
import { cheerOf } from "./cheer.ts";
import "./dress";
import { lace } from "./parts.tsx";
import { airOf } from "./sky.tsx";
import { soundsOf, tune, type VoiceName } from "./sounds.ts";
import { plantOf } from "./plant.tsx";
import { trimsOf } from "./trims.tsx";

/** 主選單：底色是那一款的主色、上緣一條花邊，選到的那一顆旁邊有一個小東西；左側欄（平板橫式、電腦）整條一樣。 */
export const navOf = (x: Scenic) =>
  function ScenicNav(props: NavProps) {
    const { c } = useTheme();
    const deco = useMemo(
      (): NavDeco => ({
        bar: lace(x.lace),
        side: (top) => ({ backgroundColor: c.navBar, borderRightWidth: 0, ...lace(x.lace, `0 ${top}px`) }),
        ink: c.navText,
        plain: true,
        pin: (k, place) => <Pic svg={x.pin} w={20 * k} h={20 * k} x="vpin" style={{ position: "absolute", top: (place === "side" ? -7 : -3) * k, left: place === "side" ? -6 * k : 1 + (k - 1) * 8 }} />,
      }),
      [c],
    );
    return <Nav {...props} deco={deco} />;
  };

export type Words = Pick<SkinSay, "watered" | "lessonDone" | "courseDone" | "emptyList">;
type Seed = { name: string; slogan: string; colors: SkinColors; say: Words; voice: VoiceName; song: string; nav: Skin["parts"]["nav"]; motion?: PageMotion };
/** 換頁：輕輕往上浮。 */
const FLOAT: PageMotion = { push: { from: { y: 44, scale: 0.96, opacity: 0 } }, tab: (dir) => ({ from: { x: 52 * dir, scale: 0.98, opacity: 0 } }), ms: 440, ease: "cubic-bezier(.2,1.1,.35,1)" };
export function makeScenic(x: Scenic, { name, slogan, colors, say, voice, song, nav, motion = FLOAT }: Seed): Skin {
  const notes = tune(song);
  const own = <P extends object>(load: () => Promise<{ default: React.ComponentType<P & { x: Scenic }> }>) =>
    lazyPart(() => load().then(({ default: Part }) => ({ default: (p: P) => <Part {...p} x={x} /> })));
  return {
    id: x.id,
    name,
    kind: "holiday",
    slogan,
    look: { ...SITE_LOOK, key: x.id, light: colors.light, dark: colors.dark, alarm: colors.alarm, card: { ...SITE_LOOK.card, radius: 20 }, trim: trimsOf(x, colors) },
    parts: {
      nav,
      gate: own(() => import("./views").then((m) => ({ default: m.ScenicGate }))),
      pass: own(() => import("./views").then((m) => ({ default: m.ScenicPass }))),
      home: own(() => import("./views").then((m) => ({ default: m.ScenicHome }))),
      today: own(() => import("./views").then((m) => ({ default: m.ScenicToday }))),
      route: own(() => import("./views").then((m) => ({ default: m.ScenicRoute }))),
      player: own(() => import("./views").then((m) => ({ default: m.ScenicPlayer }))),
      // 短影音以順暢為第一：四周不放東西，只有主選單和標題卡換裝（../stage.ts）。
      reels: lazyPart(() => import("../../../kit/src/skin/classic/reels")),
      profile: own(() => import("./views").then((m) => ({ default: m.ScenicProfile }))),
    },
    page: motion,
    cheer: cheerOf(x),
    say: { hello, water: "澆水簽到", gateTitle: x.title, gateSub: "寰宇行動大學", ...say },
    sound: soundsOf(voice, notes[0]!),
    tune: notes,
    music: ownMusic(x.id).map(({ id, title, key }) => ({ id, title, ...(key ? { url: musicUrl(key) } : {}) })),
    tree: plantOf(x),
    layer: airOf(x),
    inapp: x.id,
  };
}
