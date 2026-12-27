/** 內容的封面：圖＋四個角落的標示；沒有圖就用課名做一張文字封面（不可以留空白、也不放統一的圖）。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import type { Pic } from "../../../shared/src/content.ts";
import { type Ribbon, RIBBONS } from "../../../shared/src/settings/ribbons.ts";
import { useFront } from "../session/session.ts";
import { useTheme } from "../theme/theme.tsx";
import { covers } from "../theme/tokens.ts";
import { fitBlock } from "../ui/fit-line.ts";
import { Icon } from "../ui/icon";
import { fromPic, Img } from "../ui/img";
import { LockMask } from "../ui/lock-mask.tsx";
import { ProgressBar } from "../ui/progress.tsx";
import { Text } from "../ui/text.tsx";
import { Trim } from "../ui/trim.tsx";

/** 文字封面：底色照課程挑的顏色，沒挑過的用佈景的；字放得多大就多大。 */
export function TextCover({ title, tint, w, h, top = 0 }: { title: string; tint?: string; w: number; h: number; /** 上面讓出多少給日期標。 */ top?: number }) {
  const { c, dark, look } = useTheme();
  const [box, setBox] = useState({ w, h });
  const [bg, ink] = covers[tint ?? ""]?.[dark ? 1 : 0] ?? [c.cover, c.coverInk];
  const pad = Math.max(6, box.w * 0.07);
  const size = fitBlock(title, box.w - pad * 2, box.h - pad * 2 - top, Math.min(44, box.w * 0.125), 10);
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", padding: pad, paddingTop: pad + top, backgroundColor: bg }}>
      {look.trim ? (
        <Trim>
          <look.trim.cover />
        </Trim>
      ) : null}
      {/* 課名長到最小的字也放不下（例如整篇貼文當標題）：放得下幾行就幾行，不可以被外框切掉半個字。 */}
      <Text fixed bold center lines={Math.max(1, Math.floor((box.h - top - 4) / (size * 1.25)))} style={{ color: ink, fontSize: size, lineHeight: size * 1.25 }}>
        {title}
      </Text>
    </View>
  );
}

/** 標誌：四周留白，整個放得進去。底色照後台設的（有的標誌是白字）；沒設就是白底，深色模式另外設了才換。 */
function LogoFace({ pic, w }: { pic: Pic; w: number }) {
  const { c, dark } = useTheme();
  const back = (dark && pic.logo?.dark) || pic.logo?.color || c.textOnAccent;
  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, paddingVertical: "5%", paddingHorizontal: "11%", backgroundColor: back }}>
      <View style={{ flex: 1 }}>
        <Img {...fromPic(pic)} w={w} fill fit="contain" clear />
      </View>
    </View>
  );
}
export type CoverProps = {
  pic: Pic | null;
  title: string;
  tint?: string;
  /** 大約多寬（挑圖片大小用）。 */
  w: number;
  ratio?: number;
  radius?: number;
  eager?: boolean;
  /** 圖是標誌：整個放進框裡（圖自己帶著 logo 的不用再寫）。 */
  logo?: boolean;
  /** 右上角的日期標；over＝已經結束（灰色）。 */
  when?: { label: string; over: boolean } | null;
  /** 右下角：時間、幾個教材。 */
  time?: string;
  /** 左下角：訂閱、點閱。 */
  stats?: ReactNode;
  /** 不能看的原因：蓋上半透明的鎖。 */
  lock?: string | null;
  /** 看到哪裡 0～1；1＝看完了，左上角標「已聽完」。 */
  progress?: number;
  /** 「已聽完」的標記；後台試看時才給，平常照設定。 */
  doneMark?: Ribbon;
  children?: ReactNode;
};
export function Cover({ pic, title, tint, w, ratio = 16 / 9, radius, eager, logo, when, time, stats, lock, progress = 0, doneMark, children }: CoverProps) {
  const { c } = useTheme();
  const small = w < 190;
  const front = useFront("ribbons")?.done ?? RIBBONS.done;
  const mark = doneMark ?? front;
  const done = progress >= 0.98;
  const face = pic && (logo || pic.logo) ? pic : null;
  return (
    <Img {...fromPic(face ? null : pic)} w={w} ratio={ratio} radius={radius} eager={eager} fallback={face ? <LogoFace pic={face} w={w} /> : <TextCover title={title} tint={tint} w={w} h={w / ratio} top={when && small ? 18 : 0} />}>
      {when ? (
        <View style={{ position: "absolute", top: 0, right: 0, borderBottomLeftRadius: 10, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, backgroundColor: when.over ? "rgba(0,0,0,0.6)" : c.dangerFill }}>
          <Text variant={small ? "tiny" : "caption"} bold fixed style={{ color: c.textOnAccent }}>
            {when.label}
          </Text>
        </View>
      ) : null}
      {done && mark.on ? (
        <View style={{ position: "absolute", top: 0, left: 0, flexDirection: "row", alignItems: "center", gap: 3, borderBottomRightRadius: 10, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, backgroundColor: c.success }}>
          <Icon name="checkmark" size={14} color={c.textOnAccent} />
          <Text variant="tiny" fixed style={{ color: c.textOnAccent }}>
            {mark.text}
          </Text>
        </View>
      ) : null}
      {lock ? <LockMask text={lock} small={small} /> : null}
      {stats ? <View style={{ position: "absolute", left: 6, bottom: 6 }}>{stats}</View> : null}
      {time ? (
        <View style={{ position: "absolute", right: 6, bottom: progress && !done ? 10 : 6 }}>
          <Dark>{time}</Dark>
        </View>
      ) : null}
      {progress && !done ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <ProgressBar value={progress} height={5} color={c.gold} />
        </View>
      ) : null}
      {children}
    </Img>
  );
}
/** 疊在封面上的小黑底字；size＝縮圖很小時自己給字多大。 */
export function Dark({ children, size }: { children: string; size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ borderRadius: 6, paddingHorizontal: size ? 3 : 6, paddingVertical: 1, backgroundColor: "rgba(0,0,0,0.66)" }}>
      <Text variant="tiny" fixed lines={1} style={{ color: c.textOnAccent, ...(size ? { fontSize: size, lineHeight: size * 1.35 } : {}) }}>
        {children}
      </Text>
    </View>
  );
}
