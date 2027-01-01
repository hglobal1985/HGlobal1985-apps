/** 相簿的零件：一本相簿的卡片、照片牆上的一格（照片、相簿同一個外框；照片左下角有日期）。 */
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Dark } from "@kit/content";
import { fromPic, Icon, type IconName, Img, Press, Text } from "@kit/ui";
import { fitBlock, fitLine } from "@kit/ui/fit-line.ts";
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
  /** 左下角的小字（日期、第幾張）；空的就不放。 */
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
export function Frame({ pic, w, ratio, verb, name, note, lift = 0, onPress, onLongPress, picked, who, children }: FrameProps) {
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
/** 比這個窄就太小了：日期不放；相簿不放照片，整格變成綠底的名稱（杜杜龍 2027-01-01）。 */
const TINY = 76;
/** 下面那一條多高：跟著縮圖一起縮放，才不會縮小以後把圖蓋掉、字擠出去；太大也不要一直長。 */
const barOf = (w: number): number => Math.round(Math.min(52, Math.max(20, w * 0.29)));
/** 圖下面那一條填滿底色的橫幅：海報的「有重播」、相簿的名稱都是這一個。放在圖裡面、和圖一樣寬；字放不下就縮小、換兩行，還是放不下才把圖示收起來。 */
function Strip({ icon, label, w, high }: { icon: IconName; label: string; w: number; high: number }) {
  const { c } = useTheme();
  const pad = w < 100 ? 3 : 8;
  const pic = Math.round(Math.min(24, high * 0.56));
  const gap = w < 100 ? 3 : 6;
  // 每一格之間有縫、字也不會剛好是整數寬，留一點點才不會變成「…」。
  const [max, room] = [Math.min(20, Math.max(11, high * 0.46)), w - pad * 2 - 7];
  const one = fitLine(label, room - pic - gap, max, 1);
  // 一行放得下、字也夠大才放圖示；不然整條都給名稱，可以兩行。
  const roomy = one >= Math.min(max, 12);
  const size = roomy ? one : Math.max(fitBlock(label, room, high - 4, max, 7, 1.2), fitLine(label, room, max, 1));
  return (
    <View style={{ height: high, borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS, flexDirection: "row", alignItems: "center", justifyContent: "center", gap, paddingHorizontal: pad, backgroundColor: c.accent, overflow: "hidden" }}>
      {roomy ? <Icon name={icon} size={pic} fixed color={c.textOnAccent} /> : null}
      <Text bold fixed center lines={roomy ? 1 : 2} style={{ flexShrink: 1, color: c.textOnAccent, fontSize: size, lineHeight: size * 1.2 }}>
        {label}
      </Text>
    </View>
  );
}
/** 橫幅縮得很矮時，按得到的地方還是至少這麼高。 */
const REACH = 32;
const LOW = { position: "absolute", left: 0, right: 0, bottom: 0 } as const;
type Cell = Pick<FrameProps, "w" | "ratio" | "onPress" | "onLongPress" | "picked" | "who">;
/** 海報那一場有重播：縮圖和放大以後都是同一條（杜杜龍 2027-01-02）。 */
const REPLAY = "有重播";
/** 放大看圖時，最下面那一條：和縮圖同一個樣子，只是比較大。 */
export function ReplayBand({ title, href }: { title: string; href: string }) {
  const w = Math.min(useWindowDimensions().width - 24, 560);
  return (
    <Press squeeze="row" label={`${REPLAY}：${title}`} onPress={() => go(href)} style={{ alignSelf: "center", width: w, borderRadius: 12, overflow: "hidden" }}>
      <Strip icon="play-circle" label={REPLAY} w={w} high={56} />
    </Press>
  );
}
/** 有重播的海報，圖下面那一條大按鈕和圖一樣寬，按了直接去，不是放大（杜杜龍 2026-12-30）。 */
export function Thumb({ x, ...cell }: Cell & { x: AlbumShot }) {
  const picking = cell.picked !== undefined;
  // 正在選照片時整張都是「選」，不可以跳走。
  const mark = picking || !x.replay ? undefined : { label: REPLAY, href: x.replay };
  const high = barOf(cell.w);
  return (
    <View>
      <Frame {...cell} pic={x.pic} verb="放大" name={x.title} note={cell.w < TINY ? "" : dateOf(x)} lift={mark ? high : 0}>
        {/* 長度放右上角：手機一排四張很窄，和日期擠在一起會被切掉。 */}
        {x.video && !picking ? (
          <>
            {cell.w < TINY ? null : (
              <View style={{ position: "absolute", top: 4, right: 4 }}>
                <Dark>{x.seconds ? clock(x.seconds) : "影片"}</Dark>
              </View>
            )}
            <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Icon name="play-circle" size={Math.min(36, cell.w * 0.4)} fixed color="white" />
            </View>
          </>
        ) : null}
      </Frame>
      {/* 放在照片那顆的外面：按鈕包按鈕會兩個一起動。 */}
      {mark ? (
        <Press squeeze="row" href={mark.href} label={`${mark.label}：${x.title}`} style={[LOW, { minHeight: REACH, justifyContent: "flex-end" }]}>
          <Strip icon="play-circle" label={mark.label} w={cell.w} high={high} />
        </Press>
      ) : null}
    </View>
  );
}
/** 照片牆上的一本相簿：和照片同一個外框，只多了下面寫名稱的橫幅，右上角寫幾張；縮到很小時整格都是名稱，不放照片。 */
export function BookThumb({ title, pic, count, ...cell }: Cell & { title: string; pic: Pic | null; count: number }) {
  const { c } = useTheme();
  const { w, ratio, picked } = cell;
  const tiny = w < TINY;
  const high = tiny ? 0 : Math.max(barOf(w), Math.min(34, w * 0.4));
  const top = tiny ? markSize(w) + 4 : 0;
  const size = fitBlock(title, w - 6, w / ratio - top - 4, 16, 7, 1.18);
  return (
    <Frame {...cell} pic={tiny ? null : pic} verb="打開相簿" name={`${title}，${count} 張`} note="" lift={high}>
      {tiny ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.accent, paddingTop: top, paddingHorizontal: 3, alignItems: "center", justifyContent: "center" }}>
          <Text bold fixed center lines={Math.max(1, Math.floor((w / ratio - top - 2) / (size * 1.18)))} style={{ color: c.textOnAccent, fontSize: size, lineHeight: size * 1.18 }}>
            {title}
          </Text>
        </View>
      ) : (
        <View style={LOW}>
          <Strip icon="images" label={title} w={w} high={high} />
        </View>
      )}
      {picked === undefined ? (
        <View style={{ position: "absolute", top: tiny ? 2 : 4, right: tiny ? 2 : 4 }}>
          <Dark size={tiny ? 8 : w < 100 ? 10 : undefined}>{tiny ? String(count) : `${count} 張`}</Dark>
        </View>
      ) : null}
    </Frame>
  );
}
