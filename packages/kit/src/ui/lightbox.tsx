/**
 * 放大看圖：滿版黑底，左右換張、點兩下或兩指放大、長按（電腦按右鍵）打開功能表、點一下把按鈕藏起來（再點一下回來）、按返回或 × 關掉。
 *   {open ? <Lightbox items={photos} start={2} onClose={close} /> : null}
 * 右上角固定有「縮圖檢視」；其他按鈕（資訊、下載、分享）由 actions 給。長相是杜杜龍 2026-12-09 定案的。
 */
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useLayer } from "../layers/use-layer.ts";
import { useDeviceInsets } from "../theme/safe-area";
import { ThemeProvider, useTheme } from "../theme/theme.tsx";
import { through } from "../theme/through.ts";
import { kv } from "../store";
import { CardGrid } from "./card-grid";
import { Clip } from "./clip";
import { flashText } from "./flash.ts";
import { type HoldItem, HoldMenu } from "./hold-menu.tsx";
import { Icon } from "./icon";
import { IconButton } from "./icon-button.tsx";
import { Img } from "./img";
import { Overlay } from "./overlay";
import { Press } from "./press";
import { saveImage } from "./save-image";
import { Text } from "./text.tsx";
import { ZoomBox } from "./zoom-box";

export type LightboxItem = { url: string; caption?: string; /** 短片的播放網址（url 是它的封面）。 */ video?: string | null; /** 剛剛畫面上用多寬顯示它：大圖還沒到以前，先放已經下載好的那一張。 */ w?: number };
export type LightboxProps = {
  items: readonly LightboxItem[];
  start?: number;
  onClose: () => void;
  onIndex?: (i: number) => void;
  /** 右上角的按鈕（資訊、下載、分享）；拿到目前這一張。 */
  actions?: (item: LightboxItem, index: number) => ReactNode;
  /** 最下面說明文字的右邊（喜歡）。 */
  foot?: (item: LightboxItem, index: number) => ReactNode;
  /** 說明文字上面整條的大按鈕（有重播）。 */
  band?: (item: LightboxItem, index: number) => ReactNode;
  /** 長按的功能表多放哪些；「存到手機」「縮圖檢視」本來就有，給了 key 是 save 的就用你的。 */
  menu?: (item: LightboxItem, index: number) => HoldItem[];
  /** 已經有自己的功能表（雲端檔案）：長按改成打開它。 */
  onHold?: (item: LightboxItem, index: number) => void;
  /** 按「縮圖檢視」要做什麼（例如打開相簿的同一本）；沒給就在原地排成一格一格。 */
  onGrid?: () => void;
};
export function Lightbox(props: LightboxProps) {
  useLayer(true, props.onClose);
  return (
    <Overlay label="放大看圖">
      <ThemeProvider mode="dark">
        <Viewer {...props} />
      </ThemeProvider>
    </Overlay>
  );
}
/** 第一次放大看圖時說一次：長按有功能表。 */
const TOLD = "hg:hold-told";
/** 兩邊的箭頭墊一塊半透明黑底，白色的圖上才看得到。 */
const SIDE = { borderRadius: 99, backgroundColor: "rgba(0,0,0,0.4)" } as const;
const cover = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
function Viewer({ items, start = 0, onClose, actions, foot, band, onIndex, onGrid, menu, onHold }: LightboxProps) {
  const { c } = useTheme();
  const safe = useDeviceInsets();
  const [{ i, by }, setAt] = useState({ i: Math.min(start, items.length - 1), by: 0 });
  const [bars, setBars] = useState(true);
  const [grid, setGrid] = useState(false);
  const [stop, setStop] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (kv.get(TOLD)) return;
    kv.set(TOLD, "1");
    flashText("長按照片有更多功能，兩指可以放大", "plain");
  }, []);
  // 停在這一張一下下，再先抓好前後兩張：往旁邊滑馬上就有。
  const [calm, setCalm] = useState(-1);
  useEffect(() => {
    const t = setTimeout(() => setCalm(i), 350);
    return () => clearTimeout(t);
  }, [i]);
  const item = items[i];
  const turn = (to: number, from = 0) => {
    const n = Math.min(items.length - 1, Math.max(0, to));
    setGrid(false);
    setStop(false);
    if (n === i) return;
    setAt({ i: n, by: from });
    onIndex?.(n);
  };
  const go = (step: number) => turn(i + step, step);
  if (!item) return null;
  const toGrid = onGrid ?? (() => setGrid(!grid));
  const hold = () => (onHold ? onHold(item, i) : setHeld(true));
  const own = held ? (menu?.(item, i) ?? []) : [];
  const picks: HoldItem[] = [
    ...(own.some((x) => x.key === "save") ? [] : [{ key: "save", label: "存到手機", icon: "download-outline" as const, stay: true, act: () => void saveImage(item.video ?? item.url, item.caption || "照片") }]),
    ...own,
    ...(items.length > 1 || onGrid ? [{ key: "grid", label: "縮圖檢視", icon: "grid-outline" as const, act: toGrid }] : []),
  ];
  const show = { opacity: bars ? 1 : 0, transition: "opacity .18s" } as object;
  const hit = bars ? through : ({ pointerEvents: "none" } as const);
  return (
    <View style={{ flex: 1, backgroundColor: "black", paddingTop: safe.top, paddingBottom: safe.bottom }}>
      {grid ? (
        <ScrollView contentContainerStyle={{ paddingTop: 60, paddingBottom: 24, paddingHorizontal: 4 }}>
          <CardGrid min={112} gap={4}>
            {items.map((x, n) => (
              <Press key={`${x.url}-${n}`} squeeze="row" label={`第 ${n + 1} 張${x.caption ? `：${x.caption}` : ""}`} onPress={() => turn(n)} style={{ borderRadius: 6, overflow: "hidden", borderWidth: 2, borderColor: n === i ? c.gold : "transparent" }}>
                <Img src={x.url} w={x.w ?? 130} ratio={1} />
              </Press>
            ))}
          </CardGrid>
        </ScrollView>
      ) : (
        <ZoomBox key={i} enter={by} onSwipe={go} onDown={onClose} onHold={hold} onTap={() => (item.video ? setStop(!stop) : setBars(!bars))}>
          {item.video ? (
            <>
              <Clip src={item.video} poster={item.url} label={item.caption} stop={stop} />
              {stop ? (
                <View style={[cover, { alignItems: "center", justifyContent: "center", pointerEvents: "none" }]}>
                  <View style={{ width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" }}>
                    <Icon name="play" size={40} color="white" />
                  </View>
                </View>
              ) : null}
            </>
          ) : (
            <>
              {item.w ? <Img src={item.url} w={item.w} fill fit="contain" eager clear fallback="none" /> : null}
              <Img src={item.url} w={1600} fill fit="contain" eager clear alt={item.caption} fallback="none" />
            </>
          )}
        </ZoomBox>
      )}
      <View aria-hidden style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0, pointerEvents: "none" }}>
        {calm === i && !grid ? [items[i + 1], items[i - 1]].map((x, n) => (x && !x.video ? <Img key={n} src={x.url} w={1600} fill eager clear fallback="none" /> : null)) : null}
      </View>
      <View aria-hidden={!bars} style={[{ position: "absolute", top: safe.top, left: 0, right: 0, flexDirection: "row", alignItems: "center", padding: 4, backgroundColor: "rgba(0,0,0,0.45)" }, show, hit]}>
        <IconButton icon="close" label="關閉" color={c.textOnAccent} size={28} onPress={onClose} />
        <Text center bold lines={1} style={{ flex: 1, color: c.textOnAccent }}>
          {grid ? `${items.length} 張` : items.length > 1 ? `${i + 1}/${items.length}` : ""}
        </Text>
        <IconButton icon="grid-outline" label="縮圖檢視" color={grid ? c.gold : c.textOnAccent} onPress={toGrid} />
        {grid ? null : actions?.(item, i)}
      </View>
      {!grid && (item.caption || foot) ? (
        <View style={[{ position: "absolute", left: 0, right: 0, bottom: 0, paddingLeft: 16, paddingRight: 8, paddingTop: 6, paddingBottom: safe.bottom + 6, gap: 4, backgroundColor: "rgba(0,0,0,0.5)" }, show, hit]}>
          {band?.(item, i)}
          <View style={[{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }, through]}>
            <Text style={{ flex: 1, color: c.textOnAccent, pointerEvents: "none" } as object}>{item.caption}</Text>
            {foot?.(item, i)}
          </View>
        </View>
      ) : null}
      {!grid && items.length > 1 ? (
        <>
          {i > 0 ? (
            <View style={[{ position: "absolute", left: 4, top: "45%" }, SIDE, show, hit]}>
              <IconButton icon="chevron-back" label="上一張" color={c.textOnAccent} size={28} onPress={() => go(-1)} />
            </View>
          ) : null}
          {i < items.length - 1 ? (
            <View style={[{ position: "absolute", right: 4, top: "45%" }, SIDE, show, hit]}>
              <IconButton icon="chevron-forward" label="下一張" color={c.textOnAccent} size={28} onPress={() => go(1)} />
            </View>
          ) : null}
        </>
      ) : null}
      {held ? <HoldMenu title={item.caption || "這張照片"} subtitle={items.length > 1 ? `第 ${i + 1} 張，共 ${items.length} 張` : undefined} items={picks} onClose={() => setHeld(false)} /> : null}
    </View>
  );
}
