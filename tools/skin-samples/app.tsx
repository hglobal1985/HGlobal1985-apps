/** 只給示意影片用的樣品佈景（不上線）：場景由外面帶進來的 NYE 畫。 */
import { useEffect, useMemo, useRef } from "react";
import { View, type HostInstance } from "react-native";
import { classic } from "../../kit/src/skin/classic/index.ts";
import { HomeView } from "../../kit/src/skin/classic/home.tsx";
import { Nav, type NavDeco } from "../../kit/src/skin/classic/nav.tsx";
import { ProfileView } from "../../kit/src/skin/classic/profile.tsx";
import type { HomeProps, NavProps, ProfileProps, Skin } from "../../kit/src/skin/types.ts";
import { SITE_LOOK, type Trims, useTheme } from "../../kit/src/theme/theme.tsx";
import { chatDark, chatLight } from "../../kit/src/theme/tokens.ts";
import { CARDS } from "../cards.ts";
import { COLORS, type OtherSkin } from "../colors.ts";

type G = CanvasRenderingContext2D;
type Lib = { SCENES: Record<string, { paint(g: G, w: number, h: number, t: number, o: object): void; piece(g: G, i: number, t: number): void; cheer(g: G, w: number, h: number, u: number, x: number, y: number): void }>; PINS: Record<string, (g: G, t: number) => void>; EDGES: Record<string, (g: G) => void>; fall: (g: G, w: number, h: number, t: number, n: number, seed: number, d: (g: G, i: number, t: number) => void, v: number) => void };
const N = (): Lib => (globalThis as unknown as { NYE: Lib }).NYE;
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
function Canvas({ draw, press, style }: { draw: (g: G, w: number, h: number, t: number, hits: object[]) => void; press?: boolean; style?: object }) {
  const box = useRef<HostInstance>(null);
  useEffect(() => {
    const el = box.current as unknown as HTMLElement;
    const c = document.createElement("canvas");
    c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    el.append(c);
    const g = c.getContext("2d")!;
    const hits: { x: number; y: number; t: number }[] = [];
    let id = 0;
    const loop = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      const t = performance.now() / 1000 + 20;
      if (w && h) {
        if (c.width !== w * 2 || c.height !== h * 2) (c.width = w * 2), (c.height = h * 2);
        g.setTransform(2, 0, 0, 2, 0, 0);
        g.clearRect(0, 0, w, h);
        draw(g, w, h, t, hits.filter((x) => t - x.t < 4));
      }
      id = requestAnimationFrame(loop);
    };
    loop();
    if (press) el.addEventListener("click", (e) => { const r = el.getBoundingClientRect(); hits.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() / 1000 + 20 }); });
    return () => (cancelAnimationFrame(id), c.remove());
  }, [draw, press]);
  return <View ref={box} style={[FILL, { overflow: "hidden" }, style]} />;
}
const INK: Record<string, [string, string]> = { pa: ["#D9D4F2", "#B9F0C8"], pb: ["#F0D5DA", "#C4EBCB"], na1: ["#D9D4F2", "#B9F0C8"], na2: ["#CFE3EC", "#FFE0A8"], nb1: ["#F3CDB8", "#BFE9A0"], nb2: ["#FFE7AE", "#C9F0A0"], nya: ["#D9D4F2", "#B9F0C8"], nyb: ["#F8DCCB", "#BDEBD8"], nyc: ["#E6D5F7", "#C9F2A8"], cna: ["#F3CDB8", "#BFE9A0"], cnb: ["#F7DFC4", "#CBEBA8"], cnc: ["#CFEBD8", "#FFE29A"] };
const SAY: Record<string, [string, string, string]> = { pa: ["澆水，放煙火", "煙火放好了", "新年快樂"], pb: ["澆水，放煙火", "煙火放好了", "新年快樂"], na1: ["澆水，放煙火", "煙火放好了", "新年快樂"], na2: ["澆水，放天燈", "天燈放好了", "新年快樂"], nb1: ["澆水，舞龍舞獅", "恭喜發財", "恭喜發財"], nb2: ["澆水，領紅包", "紅包領到了", "恭喜發財"], nya: ["澆水，放煙火", "煙火放好了", "新年快樂"], nyb: ["澆水，迎曙光", "曙光看過了", "新年快樂"], nyc: ["澆水，拉彩炮", "慶祝過了", "新年快樂"], cna: ["澆水，放鞭炮", "鞭炮放好了", "恭賀新禧"], cnb: ["澆水，剪窗花", "窗花剪好了", "新春快樂"], cnc: ["澆水，領紅包", "紅包領到了", "新春大吉"] };
export default function proto(id: string): Skin {
  const card = CARDS.find((x) => x.id === id)!;
  const x = COLORS[id as OtherSkin];
  const S = N().SCENES[id]!;
  const scene = (mode: string) => (g: G, w: number, h: number, t: number, hits: object[]) => S.paint(g, w, h, t, { mode, hits });
  const [cover, side] = [scene("cover"), scene("card")];
  const pin = (g: G, w: number, h: number, t: number) => (g.translate(w / 2, h / 2), N().PINS[id]!(g, t));
  const air = (g: G, w: number, h: number, t: number) => N().fall(g, w, h, t, 15, 3, (q, i) => S.piece(q, i, t), 30);
  const edge = document.createElement("canvas");
  (edge.width = 540), (edge.height = 36);
  const eg = edge.getContext("2d")!;
  eg.scale(3, 3);
  N().EDGES[id]!(eg);
  const strip = { backgroundImage: `url(${edge.toDataURL()})`, backgroundRepeat: "repeat-x", backgroundSize: "180px 12px" };
  const css = document.createElement("style");
  css.textContent = `[data-skin=${id}]:not(.s) .nv{background:url(${edge.toDataURL()}) 0 0/180px 12px repeat-x,var(--g)}`;
  document.head.append(css);
  const art = document.createElement("canvas");
  (art.width = 640), (art.height = 360);
  const ag = art.getContext("2d")!;
  ag.scale(2, 2);
  S.paint(ag, 320, 180, 31, { mode: "card" });
  const still = `url(${art.toDataURL("image/jpeg", 0.9)})`;
  function MyNav(p: NavProps) {
    const { c } = useTheme();
    const deco = useMemo((): NavDeco => ({ bar: strip as object, side: () => ({ backgroundColor: c.navBar, borderRightWidth: 0 }), ink: c.navText, plain: true, pin: (k) => <View style={{ position: "absolute", top: -10 * k, left: -3, width: 34 * k, height: 34 * k, zIndex: 2, pointerEvents: "none" }}><Canvas draw={pin} style={{ overflow: "visible" }} /></View> }), [c]);
    return <Nav {...p} deco={deco} />;
  }
  const veil = { backgroundImage: `linear-gradient(100deg, ${x.light.navBar}66, ${x.light.navBar}E6 45%)` } as object;
  const Home = (p: HomeProps) => <HomeView {...p} ink="#FFFFFF" scene={<><Canvas draw={side} /><View style={[FILL, veil]} /></>} cover={<View style={{ height: 206, borderRadius: 20, overflow: "hidden" }}><Canvas draw={cover} press /></View>} />;
  const Profile = (p: ProfileProps) => <ProfileView {...p} back={<View style={[FILL, { maskImage: "linear-gradient(100deg, transparent 22%, #000 62%)" } as object]}><Canvas draw={side} /></View>} />;
  const [back, mine] = INK[id]!;
  const trims: Trims = {
    spot: () => null,
    cover: () => <View aria-hidden style={[FILL, { pointerEvents: "none", backgroundImage: still, backgroundSize: "cover", backgroundPosition: "50% 100%" } as object]} />,
    crown: () => <View aria-hidden style={[{ position: "absolute", top: 0, left: 0, right: 0, height: 230, pointerEvents: "none", opacity: 0.9 }, { maskImage: "linear-gradient(#000 55%, transparent)" } as object]}><Canvas draw={side} /></View>,
    chat: { back: () => <View aria-hidden style={[FILL, { pointerEvents: "none", backgroundColor: back }]}><View style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: 300, opacity: 0.72 }, { maskImage: "linear-gradient(transparent, #000 60%)" } as object]}><Canvas draw={side} /></View></View>, light: { ...chatLight, back, mine, side: x.plain.ink }, dark: { ...chatDark, back: x.dark.background } },
  };
  const [water, watered, gateTitle] = SAY[id]!;
  return {
    ...classic, id, name: card.name, kind: "holiday", slogan: "",
    look: { ...SITE_LOOK, key: id, light: x.light, dark: x.dark, alarm: x.alarm, card: { ...SITE_LOOK.card, radius: 20 }, trim: trims },
    parts: { ...classic.parts, nav: MyNav, home: Home, profile: Profile },
    say: { ...classic.say, water, watered, gateTitle },
    music: [],
    inapp: id,
    layer: ({ path }) => (/^\/(?:home|find|me)\/?$/.test(path) ? <View aria-hidden style={[FILL, { pointerEvents: "none", zIndex: 5 }]}><Canvas draw={air} /></View> : null),
    cheer: () => {
      const c = document.createElement("canvas");
      const [w, h] = [innerWidth, innerHeight];
      (c.width = w * 2), (c.height = h * 2);
      c.style.cssText = `position:fixed;inset:0;width:${w}px;height:${h}px;pointer-events:none;z-index:9999`;
      document.body.append(c);
      const g = c.getContext("2d")!;
      const t0 = performance.now();
      const loop = () => {
        const u = (performance.now() - t0) / 1000;
        if (u > 2.4) return c.remove();
        g.setTransform(2, 0, 0, 2, 0, 0);
        g.globalAlpha = 1;
        g.clearRect(0, 0, w, h);
        g.save();
        S.cheer(g, w, h, u, w / 2, h);
        g.restore();
        requestAnimationFrame(loop);
      };
      loop();
    },
  };
}
