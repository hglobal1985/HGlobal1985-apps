/** 內容的封面：圖＋四個角落的標示；沒有圖就用佈景的風景加上課名（ui/text-cover.tsx），不可以留空白。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import type { Pic } from "../../../shared/src/content.ts";
import { type Ribbon, RIBBONS } from "../../../shared/src/settings/ribbons.ts";
import { useFront } from "../session/session.ts";
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "../ui/icon";
import { fromPic, Img } from "../ui/img";
import { LockMask } from "../ui/lock-mask.tsx";
import { ProgressBar } from "../ui/progress.tsx";
import { Text } from "../ui/text.tsx";
import { TextCover } from "../ui/text-cover.tsx";

/** 標誌：四周留白，整個放得進去。底色照後台設的（有的標誌是白字）；沒設就是白底，深色模式另外設了才換。 */
function LogoFace({ pic, w, night }: { pic: Pic; w: number; night?: string }) {
  const { c, dark } = useTheme();
  const back = (dark && (night || pic.logo?.dark)) || pic.logo?.color || c.textOnAccent;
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
  /** 以前每門課自己挑的底色；現在一律用佈景的風景。 */
  tint?: string;
  /** 大約多寬（挑圖片大小用）。 */
  w: number;
  ratio?: number;
  radius?: number;
  eager?: boolean;
  /** 圖是標誌：整個放進框裡（圖自己帶著 logo 的不用再寫）。 */
  logo?: boolean;
  /** 標誌在深色畫面固定用這個底色（不給就照後台設的）。 */
  logoNight?: string;
  /** 和封面輪流放的其他照片（最多兩張），一秒換一張。 */
  turns?: readonly Pic[];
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
export function Cover({ pic, title, w, ratio = 16 / 9, radius, eager, logo, logoNight, turns, when, time, stats, lock, progress = 0, doneMark, children }: CoverProps) {
  const { c, sz } = useTheme();
  const small = w < 190;
  const front = useFront("ribbons")?.done ?? RIBBONS.done;
  const mark = doneMark ?? front;
  const done = progress >= 0.98;
  const face = pic && (logo || pic.logo) ? pic : null;
  return (
    <Img {...fromPic(face ? null : pic)} w={w} ratio={ratio} radius={radius} eager={eager} fallback={face ? <LogoFace pic={face} w={w} night={logoNight} /> : <TextCover title={title} w={w} h={w / ratio} top={when ? (small ? 18 : 26) : 0} bottom={small && time ? sz(18) + (progress && !done ? 4 : 0) : 0} />}>
      {turns?.length ? <Turns pics={turns.slice(0, 2)} w={w} /> : null}
      {when ? (
        <View style={{ position: "absolute", top: 0, right: 0, borderBottomLeftRadius: 10, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, backgroundColor: when.over ? "rgba(0,0,0,0.6)" : c.dangerFill }}>
          <Text variant={small ? "tiny" : "caption"} bold fixed="label" style={{ color: c.textOnAccent }}>
            {when.label}
          </Text>
        </View>
      ) : null}
      {done && mark.on ? (
        <View style={{ position: "absolute", top: 0, left: 0, flexDirection: "row", alignItems: "center", gap: 3, borderBottomRightRadius: 10, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, backgroundColor: c.success }}>
          <Icon name="checkmark" size={14} color={c.textOnAccent} />
          <Text variant="tiny" fixed="label" style={{ color: c.textOnAccent }}>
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
/**
 * 輪流放的照片疊在封面上，換哪一張全部交給樣式（theme/kit.css 的 data-turn）：不用計時器，畫面沒在看就不花力氣。
 * 平常是透明的，所以手機 App、開了「減少動態效果」時就停在封面那一張；還沒下載好的也是透明的，不會閃一塊灰。
 */
const Turns = ({ pics, w }: { pics: readonly Pic[]; w: number }) => (
  <>
    {pics.map((p, i) => (
      <View key={p.src} aria-hidden {...({ dataSet: { turn: `${pics.length + 1}-${i + 1}` } } as object)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: 0, pointerEvents: "none" }}>
        <Img {...fromPic(p)} w={w} fill fallback="none" clear />
      </View>
    ))}
  </>
);
/** 疊在封面上的小黑底字；size＝縮圖很小時自己給字多大。 */
export function Dark({ children, size }: { children: string; size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ borderRadius: 6, paddingHorizontal: size ? 3 : 6, paddingVertical: 1, backgroundColor: "rgba(0,0,0,0.66)" }}>
      <Text variant="tiny" fixed={size ? true : "label"} lines={1} style={{ color: c.textOnAccent, ...(size ? { fontSize: size, lineHeight: size * 1.35 } : {}) }}>
        {children}
      </Text>
    </View>
  );
}
