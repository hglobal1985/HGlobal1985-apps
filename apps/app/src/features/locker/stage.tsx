/**
 * 檔案頁上半部的預覽：固定佔半個螢幕、不跟著捲。正中間那一顆照種類決定做什麼（播放、放大看圖、打開文件、打開連結），能下載的旁邊並排「下載」。
 * 影片和聲音交給全站唯一的播放器：它會剛好蓋在這一格上面，離開這一頁就縮成小視窗。
 */
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pressBack } from "@kit/layers";
import { through, useLayout, useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { Icon, IconButton, type IconName, Img, Press, Text } from "@kit/ui";
import { fileKind } from "@shared/links.ts";
import { levelWord, type LockerFilePage } from "@shared/locker.ts";
import { clock } from "@shared/time.ts";
import { needNow } from "@/shell/slots.ts";
import { Blur } from "../play/player/controls.tsx";
import { spot } from "../play/player/look.ts";
import { fileIcon } from "../studio/pics.ts";
import { Embed } from "./embed";
import type { Main } from "./open.ts";
import { levelIcon } from "./parts.tsx";

/** 播放器認得「這一頁」的記號。 */
export const placeOf = (id: string): string => `file:${id}`;
type Props = {
  d: LockerFilePage;
  main: Main;
  up: string;
  /** 正在用官方的嵌入播放器看。 */
  embedded: boolean;
  onOpen: () => void;
  /** 能不能下載；不能就灰色，按了說原因。 */
  save: { why?: string; onPress: () => void } | null;
  onLevel: () => void;
  /** 放在別的畫面裡（找課的原地預覽）：沒有返回，橫的 16:9。 */
  within?: boolean;
};
export function FileStage({ d, main, up, embedded, onOpen, save, onLevel, within }: Props) {
  const { c } = useTheme();
  const { file: f } = d;
  const safe = useSafeAreaInsets();
  const { width, split } = useLayout();
  const { height: see } = useVisible();
  const box = useRef<HostInstance>(null);
  const media = main.key === "play";
  useLayoutEffect(() => {
    if (!media) return;
    const mine = { el: box.current, course: placeOf(f.id), up, edit: null };
    spot.set(mine);
    needNow("player");
    return () => spot.set((s) => (s === mine ? null : s));
  }, [media, f.id, up]);
  const wide = split && !within ? width * 0.62 : width;
  const h = within ? Math.round((width * 9) / 16) : Math.round(split ? Math.min((wide * 9) / 16, see * 0.62) : see / 2);
  const pic = f.kind === "image" ? (d.url ?? f.thumb) : f.thumb;
  return (
    <View style={{ backgroundColor: "black", paddingTop: within ? 0 : safe.top }}>
      <View ref={box} collapsable={false} style={{ height: h, overflow: "hidden", backgroundColor: "black" }}>
        {embedded && d.embed ? (
          <Embed url={d.embed} title={f.name} />
        ) : (
          <>
            <Blur src={f.thumb} />
            {pic ? <Img src={pic} fill fit="contain" w={Math.min(1280, Math.round(wide))} eager clear alt={f.name} fallback="none" /> : <Blank icon={fileIcon(f.kind)[0]} label={fileKind(f.kind).label} />}
            <Press squeeze="none" label={main.label} onPress={onOpen} style={{ position: "absolute", inset: 0 }} aria-hidden tabIndex={-1} />
            <View style={[{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", alignContent: "center", flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 12 }, through]}>
              <Pill icon={main.icon} label={main.label} off={!!main.why} onPress={onOpen} main />
              {save ? <Pill icon="download-outline" label="下載" off={!!save.why} onPress={save.onPress} /> : null}
            </View>
            {f.seconds > 0 ? (
              <Dark style={{ position: "absolute", right: 10, bottom: 10, paddingHorizontal: 9, height: 26 }}>
                <Text fixed bold style={{ color: "white", fontSize: 13, lineHeight: 18 }}>
                  {clock(f.seconds)}
                </Text>
              </Dark>
            ) : null}
          </>
        )}
        <View style={[{ position: "absolute", top: 4, left: 4, right: 8, flexDirection: "row", alignItems: "center", gap: 6 }, through]}>
          {within ? null : (
            <Dark>
              <IconButton icon="chevron-back" label="返回" color="white" onPress={() => pressBack(up)} />
            </Dark>
          )}
          {d.edit && !within ? (
            <Press label={`誰看得到：${levelWord(f).title}，按了可以改`} onPress={onLevel} hitSlop={6}>
              <Dark style={{ flexDirection: "row", gap: 5, height: 34, paddingHorizontal: 12 }}>
                <Icon name={levelIcon(f.level)} size={16} color="white" fixed />
                <Text fixed bold style={{ color: "white", fontSize: 14, lineHeight: 20 }}>
                  {f.pending ? "還沒選誰看得到" : levelWord(f).title}
                </Text>
                <Icon name="chevron-down" size={14} color="white" fixed />
              </Dark>
            </Press>
          ) : null}
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
    </View>
  );
}
/** 底圖是淺色的時候，白色的字和箭頭也要看得到。 */
const Dark = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[{ borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.5)" }, style]}>{children}</View>;

/** 沒有圖可以看的（聲音、壓縮檔…）：大大的圖示。 */
function Blank({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={{ position: "absolute", inset: 0, alignItems: "center", paddingTop: "14%", gap: 6, opacity: 0.8 }}>
      <Icon name={icon} size={56} color="white" fixed />
      <Text style={{ color: "white" }}>{label}</Text>
    </View>
  );
}
function Pill({ icon, label, off, main, onPress }: { icon: IconName; label: string; off?: boolean; main?: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press label={label} aria-disabled={off} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(7), minHeight: sz(48), paddingHorizontal: sp(20), borderRadius: 99, backgroundColor: off ? "rgba(0,0,0,.6)" : main ? c.accent : c.surface, borderWidth: main ? 0 : 1.5, borderColor: c.accent, opacity: off ? 0.75 : 0.97 }}>
      <Icon name={icon} size={22} color={off || main ? "white" : c.accentText} />
      <Text bold style={{ color: off || main ? "white" : c.accentText }}>
        {label}
      </Text>
    </Press>
  );
}
