/** 相簿的零件：一本相簿的卡片、一張縮圖（左下角一律有日期）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Dark } from "@kit/content";
import { fromPic, Icon, Img, Press, Text } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import { clock, twDay } from "@shared/time.ts";
import type { PhotoScope } from "@shared/gate.ts";
import type { AlbumShot } from "@shared/walk/album.ts";
import { markSize, ScopeMark } from "../share/scope-mark.tsx";

/** 縮圖上的日期：哪一天的，沒有就用上傳日期；一律「2026/12/12」。 */
const dateOf = (x: AlbumShot): string => (x.on ?? (x.at ? twDay(Date.parse(x.at)) : "")).replaceAll("-", "/");

/** 四張拼成一張；不到四張就只放第一張。 */
export function Mosaic({ pics, ratio }: { pics: readonly Pic[]; ratio: number }) {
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
type ThumbProps = {
  x: AlbumShot;
  /** 大約多寬。 */
  w: number;
  ratio: number;
  onPress: () => void;
  onLongPress?: () => void;
  /** 正在複選：true＝選了、false＝還沒選。 */
  picked?: boolean;
  /** 圖下面那一條大按鈕（有重播）：和圖一樣寬，按了直接去，不是放大（杜杜龍 2026-12-30）。 */
  mark?: { label: string; href: string };
  /** 左上角：誰看得到（只給可以改的人看）。 */
  who?: PhotoScope;
};
/** 那一條有多高：手指點得準。 */
const BAR = 44;
export function Thumb({ x, w, ratio, onPress, onLongPress, picked, mark: asked, who }: ThumbProps) {
  const { c } = useTheme();
  const picking = picked !== undefined;
  // 正在選照片時整張都是「選」，不可以跳走。
  const mark = picking ? undefined : asked;
  return (
    <View>
      <Press squeeze="row" role={picking ? "checkbox" : "button"} aria-checked={picked} label={`${picking ? "選" : "放大"}：${x.title}`} onPress={onPress} onLongPress={onLongPress} delayLongPress={420} style={{ borderRadius: 8, overflow: "hidden", borderWidth: picked ? 3 : 0, borderColor: c.gold }}>
        <Img {...fromPic(x.pic)} w={w} ratio={ratio}>
          <View style={{ position: "absolute", left: 4, right: 4, bottom: mark ? BAR + 4 : 4, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
            {dateOf(x) ? <Dark size={w < 92 ? Math.max(7, (w - 16) / 6.2) : undefined}>{dateOf(x)}</Dark> : null}
          </View>
          {who ? (
            <View style={{ position: "absolute", top: 4, left: 4 }}>
              <ScopeMark scope={who} size={markSize(w)} />
            </View>
          ) : null}
          {/* 長度放右上角：手機一排四張很窄，和日期擠在一起會被切掉。 */}
          {x.video && !picking ? (
            <View style={{ position: "absolute", top: 4, right: 4 }}>
              <Dark>{x.seconds ? clock(x.seconds) : "影片"}</Dark>
            </View>
          ) : null}
          {x.video && !picking ? (
            <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Icon name="play-circle" size={36} color="white" />
            </View>
          ) : null}
          {picking ? (
            <View style={{ position: "absolute", top: 6, right: 6, borderRadius: 99, backgroundColor: picked ? c.gold : "rgba(0,0,0,0.45)" }}>
              <Icon name={picked ? "checkmark-circle" : "ellipse-outline"} size={26} color={picked ? c.ink : "white"} />
            </View>
          ) : null}
        </Img>
      </Press>
      {/* 放在照片那顆的外面：按鈕包按鈕會兩個一起動。 */}
      {mark ? (
        <Press squeeze="row" href={mark.href} label={`${mark.label}：${x.title}`} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: c.accent }}>
          <Icon name="play-circle" size={Math.min(24, w * 0.18)} fixed color={c.textOnAccent} />
          <Text bold fixed lines={1} style={{ color: c.textOnAccent, fontSize: Math.min(17, Math.max(10, w * 0.11)) }}>
            {mark.label}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
