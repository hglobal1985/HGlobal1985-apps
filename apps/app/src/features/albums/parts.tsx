/** 相簿的零件：一本相簿的卡片、照片牆上的一格（照片、相簿同一個外框；照片左下角一律有日期）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Dark } from "@kit/content";
import { fromPic, Icon, type IconName, Img, Press, Text } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import { clock, twDay } from "@shared/time.ts";
import type { PhotoScope } from "@shared/gate.ts";
import type { AlbumShot } from "@shared/walk/album.ts";
import { markSize, ScopeMark } from "../share/scope-mark.tsx";

/** 縮圖上的日期：哪一天的，沒有就用上傳日期；一律「2026/12/12」。 */
const dateOf = (x: AlbumShot): string => (x.on ?? (x.at ? twDay(Date.parse(x.at)) : "")).replaceAll("-", "/");

/** 四張拼成一張；不到四張就只放第一張。 */
function Mosaic({ pics, ratio }: { pics: readonly Pic[]; ratio: number }) {
  if (pics.length < 4) return <Img {...fromPic(pics[0] ?? null)} w={190} ratio={ratio} />;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 2, aspectRatio: ratio, overflow: "hidden" }}>
      {pics.slice(0, 4).map((p, i) => (
        <View key={i} style={{ flexBasis: "49%", flexGrow: 1, height: "49.5%" }}>
          <Img {...fromPic(p)} w={95} fill />
        </View>
      ))}
    </View>
  );
}
export function Shelf({ title, sub, count, pics, path }: { title: string; sub?: string; count: number; pics: readonly Pic[]; path: string }) {
  const { c, sp, look } = useTheme();
  return (
    <Press squeeze="row" href={path} label={`${title}，${count} 張`} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <Mosaic pics={pics} ratio={1} />
      <View style={{ paddingHorizontal: sp(10), paddingVertical: sp(8), gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(6) }}>
          <Text bold lines={2} style={{ flex: 1 }}>
            {title}
          </Text>
          <Text variant="caption" tone="muted">
            {String(count)}
          </Text>
        </View>
        {sub ? (
          <Text variant="caption" tone="muted" lines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
type FrameProps = {
  pic: Pic | null;
  /** 大約多寬。 */
  w: number;
  ratio: number;
  /** 念給看不到畫面的人聽：平常做什麼、叫什麼。 */
  verb: string;
  name: string;
  /** 左下角的小字：照片寫日期、相簿寫幾張。 */
  note: string;
  /** 下面有橫幅時，小字要往上讓多高。 */
  lift?: number;
  onPress: () => void;
  onLongPress?: () => void;
  /** 正在複選：true＝選了、false＝還沒選。 */
  picked?: boolean;
  /** 左上角：誰看得到（只給可以改的人看）。 */
  who?: PhotoScope;
  children?: ReactNode;
};
/** 照片牆上的一格：照片和相簿同一個外框（大小、圓角、字、記號、打勾），杜杜龍 2027-01-01：兩種要排在一起、長得一樣。 */
function Frame({ pic, w, ratio, verb, name, note, lift = 0, onPress, onLongPress, picked, who, children }: FrameProps) {
  const { c } = useTheme();
  const picking = picked !== undefined;
  return (
    <Press squeeze="row" role={picking ? "checkbox" : "button"} aria-checked={picked} label={`${picking ? "選" : verb}：${name}`} onPress={onPress} onLongPress={onLongPress} delayLongPress={420} style={{ borderRadius: RADIUS, overflow: "hidden", borderWidth: picked ? 3 : 0, borderColor: c.gold }}>
      <Img {...fromPic(pic)} w={w} ratio={ratio}>
        {children}
        <View style={{ position: "absolute", left: 4, right: 4, bottom: lift + 4, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          {note ? <Dark size={w < 92 ? Math.max(7, (w - 16) / 6.2) : undefined}>{note}</Dark> : null}
        </View>
        {who ? (
          <View style={{ position: "absolute", top: 4, left: 4 }}>
            <ScopeMark scope={who} size={markSize(w)} />
          </View>
        ) : null}
        {picking ? (
          <View style={{ position: "absolute", top: 6, right: 6, borderRadius: 99, backgroundColor: picked ? c.gold : "rgba(0,0,0,0.45)" }}>
            <Icon name={picked ? "checkmark-circle" : "ellipse-outline"} size={26} color={picked ? c.ink : "white"} />
          </View>
        ) : null}
      </Img>
    </Press>
  );
}
const RADIUS = 8;
/** 橫幅有多高：手指點得準。 */
const BAR = 44;
/** 圖下面那一條填滿底色的橫幅：海報的「有重播」、相簿的名稱都是這一個。放在圖裡面、和圖一樣寬。 */
function Strip({ icon, label, w, high = BAR }: { icon: IconName; label: string; w: number; high?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ height: high, borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: w < 100 ? 3 : 6, paddingHorizontal: w < 100 ? 4 : 8, backgroundColor: c.accent }}>
      <Icon name={icon} size={Math.min(24, w * 0.18)} fixed color={c.textOnAccent} />
      <Text bold fixed lines={1} style={{ flexShrink: 1, color: c.textOnAccent, fontSize: Math.min(17, Math.max(10, w * 0.11)) }}>
        {label}
      </Text>
    </View>
  );
}
const LOW = { position: "absolute", left: 0, right: 0, bottom: 0 } as const;
type Cell = Pick<FrameProps, "w" | "ratio" | "onPress" | "onLongPress" | "picked" | "who">;
/** mark＝圖下面那一條大按鈕（有重播）：和圖一樣寬，按了直接去，不是放大（杜杜龍 2026-12-30）。 */
export function Thumb({ x, mark: asked, ...cell }: Cell & { x: AlbumShot; mark?: { label: string; href: string } }) {
  const picking = cell.picked !== undefined;
  // 正在選照片時整張都是「選」，不可以跳走。
  const mark = picking ? undefined : asked;
  return (
    <View>
      <Frame {...cell} pic={x.pic} verb="放大" name={x.title} note={dateOf(x)} lift={mark ? BAR : 0}>
        {/* 長度放右上角：手機一排四張很窄，和日期擠在一起會被切掉。 */}
        {x.video && !picking ? (
          <>
            <View style={{ position: "absolute", top: 4, right: 4 }}>
              <Dark>{x.seconds ? clock(x.seconds) : "影片"}</Dark>
            </View>
            <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Icon name="play-circle" size={36} color="white" />
            </View>
          </>
        ) : null}
      </Frame>
      {/* 放在照片那顆的外面：按鈕包按鈕會兩個一起動。 */}
      {mark ? (
        <Press squeeze="row" href={mark.href} label={`${mark.label}：${x.title}`} style={LOW}>
          <Strip icon="play-circle" label={mark.label} w={cell.w} />
        </Press>
      ) : null}
    </View>
  );
}
/** 照片牆上的一本相簿：和照片同一個外框，只多了下面寫名稱的橫幅；封面是裡面最前面的那一張。 */
export function BookThumb({ title, pic, count, ...cell }: Cell & { title: string; pic: Pic | null; count: number }) {
  // 不是另外一顆按鈕，一排放很多張時可以矮一點，照片才看得到。
  const high = Math.round(Math.min(BAR, Math.max(24, cell.w * 0.28)));
  return (
    <Frame {...cell} pic={pic} verb="打開相簿" name={`${title}，${count} 張`} note={`${count} 張`} lift={high}>
      <View style={LOW}>
        <Strip icon="images" label={title} w={cell.w} high={high} />
      </View>
    </Frame>
  );
}
