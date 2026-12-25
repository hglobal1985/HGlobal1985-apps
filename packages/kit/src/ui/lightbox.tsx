/** 放大看圖：滿版黑底，左右換張、按返回或 × 關掉。`{open ? <Lightbox items={photos} start={2} onClose={close} /> : null}` */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useLayer } from "../layers/use-layer.ts";
import { useDeviceInsets } from "../theme/safe-area";
import { ThemeProvider, useTheme } from "../theme/theme.tsx";
import { through } from "../theme/through.ts";
import { Clip } from "./clip";
import { IconButton } from "./icon-button.tsx";
import { Img } from "./img";
import { Overlay } from "./overlay";
import { Text } from "./text.tsx";
import { ZoomBox } from "./zoom-box";

export type LightboxItem = { url: string; caption?: string; /** 短片的播放網址（url 是它的封面）。 */ video?: string | null; /** 剛剛畫面上用多寬顯示它：大圖還沒到以前，先放已經下載好的那一張。 */ w?: number };
export type LightboxProps = { items: readonly LightboxItem[]; start?: number; onClose: () => void; /** 右上角的按鈕（下載、分享、設為封面）；拿到目前這一張。 */ actions?: (item: LightboxItem, index: number) => ReactNode; onIndex?: (i: number) => void };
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
function Viewer({ items, start = 0, onClose, actions, onIndex }: LightboxProps) {
  const { c } = useTheme();
  const safe = useDeviceInsets();
  const [i, setI] = useState(Math.min(start, items.length - 1));
  const item = items[i];
  const go = (by: number) => {
    const n = Math.min(items.length - 1, Math.max(0, i + by));
    setI(n);
    onIndex?.(n);
  };
  if (!item) return null;
  return (
    <View style={{ flex: 1, backgroundColor: "black", paddingTop: safe.top, paddingBottom: safe.bottom }}>
      <ZoomBox key={i} onSwipe={go} onDown={onClose}>
        {item.video ? (
          <Clip src={item.video} poster={item.url} label={item.caption} />
        ) : (
          <>
            {item.w ? <Img src={item.url} w={item.w} fill fit="contain" eager clear fallback="none" /> : null}
            <Img src={item.url} w={1600} fill fit="contain" eager clear alt={item.caption} fallback="none" />
          </>
        )}
      </ZoomBox>
      <View style={[{ position: "absolute", top: safe.top, left: 0, right: 0, flexDirection: "row", alignItems: "center", padding: 4 }, through]}>
        <IconButton icon="close" label="關閉" color={c.textOnAccent} size={28} onPress={onClose} />
        <Text center bold style={{ flex: 1, color: c.textOnAccent }}>
          {items.length > 1 ? `${i + 1}/${items.length}` : ""}
        </Text>
        {actions ? actions(item, i) : <View style={{ width: 48 }} />}
      </View>
      {item.caption ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: safe.bottom, padding: 16, backgroundColor: "rgba(0,0,0,0.5)", pointerEvents: "none" }}>
          <Text center style={{ color: c.textOnAccent }}>
            {item.caption}
          </Text>
        </View>
      ) : null}
      {items.length > 1 ? (
        <>
          {i > 0 ? (
            <View style={{ position: "absolute", left: 4, top: "45%" }}>
              <IconButton icon="chevron-back" label="上一張" color={c.textOnAccent} size={32} onPress={() => go(-1)} />
            </View>
          ) : null}
          {i < items.length - 1 ? (
            <View style={{ position: "absolute", right: 4, top: "45%" }}>
              <IconButton icon="chevron-forward" label="下一張" color={c.textOnAccent} size={32} onPress={() => go(1)} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
