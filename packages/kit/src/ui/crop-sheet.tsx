/**
 * 剪圖：在整張圖上框出要的那一塊（拖框、拉四個角，或用下面的滑桿調大小）；也可以整張放進去。
 *   {job ? <CropSheet uri={job.uri} start={舊的框} onDone={({ file, box }) => …上傳 file、記住 box…} onClose={() => setJob(null)} /> : null}
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, PanResponder, View } from "react-native";
import { feel } from "../feel/feel.ts";
import { useTheme } from "../theme/theme.tsx";
import { useVisible } from "../theme/visible";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { Button } from "./button.tsx";
import { boxTall, type CropArea, firstBox, fitBox, maxWide, pullCorner, zoomBox } from "./crop-core.ts";
import { cropImage, type CropBox, type Cropped } from "./files";
import { flashText } from "./flash.ts";
import { Loading } from "./loading.tsx";
import { SegmentTabs } from "./segment-tabs.tsx";
import { Slider } from "./slider.tsx";
import { Text } from "./text.tsx";

export type CropSheetProps = {
  /** 整張圖的網址（剛選的照片用 picked.uri）。 */
  uri: string;
  /** 剪出來的寬 ÷ 高。 */
  ratio?: number;
  /** 上次框在哪裡；給 null 從頭開始。 */
  start?: CropBox | null;
  title?: string;
  /** box＝null 是「整張放進去」。 */
  onDone: (got: Cropped & { box: CropBox | null }) => void;
  onClose: () => void;
};
export function CropSheet({ title = "框出封面", onClose, ...rest }: CropSheetProps) {
  return (
    <BottomSheet title={title} tall scroll={false} closeLabel={false} onClose={onClose}>
      <Body {...rest} />
    </BottomSheet>
  );
}
function Body({ uri, ratio = 16 / 9, start, onDone }: Omit<CropSheetProps, "title" | "onClose">) {
  const { sp, c } = useTheme();
  const close = useSheetDismiss();
  const { height } = useVisible();
  const [area, setArea] = useState<CropArea | null>(null);
  const [bad, setBad] = useState(false);
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, w: 1 });
  const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(0);
  useEffect(() => {
    Image.getSize(
      uri,
      (width, tall) => {
        const a = { width, height: tall, ratio };
        setArea(a);
        setBox(start ? fitBox(a, start) : firstBox(a));
      },
      () => setBad(true),
    );
  }, [uri, ratio, start]);
  const done = async () => {
    setBusy(true);
    try {
      const got = await cropImage(uri, whole ? null : box, { ratio });
      feel("done");
      close(() => onDone({ ...got, box: whole ? null : box }));
    } catch (e) {
      flashText(e instanceof Error && e.message ? e.message : "這張圖打不開，請換一張試試", "bad");
      setBusy(false);
    }
  };
  // 圖放得進畫面、框和按鈕也都看得到。
  const k = area && wide ? Math.min(wide / area.width, (height * 0.5) / area.height) : 0;
  const size = area ? { width: area.width * k, height: area.height * k } : { width: 0, height: 0 };
  return (
    <View style={{ flex: 1, gap: sp(12) }}>
      <SegmentTabs options={[{ key: "part", label: "框出一塊" }, { key: "whole", label: "整張放進去" }]} value={whole ? "whole" : "part"} onChange={(v) => setWhole(v === "whole")} />
      <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" }}>
        {bad ? (
          <Text tone="muted">這張圖打不開，請換一張試試</Text>
        ) : !area || !k ? (
          <Loading />
        ) : whole ? (
          <View style={{ width: Math.min(wide, height * 0.5 * ratio), aspectRatio: ratio, borderRadius: 14, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
            <Image source={{ uri }} blurRadius={14} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", opacity: 0.8 }} />
            <Image source={{ uri }} resizeMode="contain" style={{ width: "100%", height: "100%" }} />
          </View>
        ) : (
          <View style={{ ...size, overflow: "hidden", borderRadius: 10 }}>
            <Image source={{ uri }} style={size} />
            <Frame area={area} size={size} box={box} onChange={setBox} />
          </View>
        )}
      </View>
      {area && !whole && maxWide(area) > 0.25 ? <Slider label="框的大小" valueText={`${Math.round(box.w * 100)}%`} value={(box.w - 0.2) / Math.max(0.01, maxWide(area) - 0.2)} onDrag={(v) => setBox((b) => zoomBox(area, b, 0.2 + v * (maxWide(area) - 0.2)))} onChange={(v) => setBox((b) => zoomBox(area, b, 0.2 + v * (maxWide(area) - 0.2)))} /> : null}
      <Text variant="caption" tone="muted" center>
        {whole ? "整張都看得到，旁邊空的地方用同一張圖墊著" : "拖亮的地方選位置，拉四個角或下面的滑桿調大小"}
      </Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.6 }}>
          <Button fullWidth label={whole ? "整張放進去" : "用這一塊"} loading={busy} disabled={!area} onPress={() => void done()} />
        </View>
      </View>
    </View>
  );
}

/** 亮的那一塊；外面壓暗。四個角的把手畫得小、按得到的範圍很大。 */
function Frame({ area, size, box, onChange }: { area: CropArea; size: { width: number; height: number }; box: CropBox; onChange: (b: CropBox) => void }) {
  const { c } = useTheme();
  const live = useRef({ area, size, box, onChange, from: box });
  Object.assign(live.current, { area, size, box, onChange });
  const [move, corners] = useMemo(() => {
    const pan = (change: (from: CropBox, dx: number, dy: number) => CropBox) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => void (live.current.from = live.current.box),
        onPanResponderMove: (_, g) => live.current.onChange(change(live.current.from, g.dx / live.current.size.width, g.dy / live.current.size.height)),
      }).panHandlers;
    const corner = (right: boolean, low: boolean) =>
      pan((b, dx, dy) => {
        const a = live.current.area;
        // 手指往斜的拉：左右、上下哪個動得多就聽哪個的。
        const byX = right ? dx : -dx;
        const byY = ((low ? dy : -dy) * a.height * a.ratio) / a.width;
        return pullCorner(a, b, right, low, Math.abs(byX) > Math.abs(byY) ? byX : byY);
      });
    return [pan((b, dx, dy) => fitBox(live.current.area, { ...b, x: b.x + dx, y: b.y + dy })), [[false, false], [true, false], [false, true], [true, true]].map(([r, l]) => ({ right: r!, low: l!, on: corner(r!, l!) }))] as const;
  }, []);
  const key = (e: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.nativeEvent.key ?? ""];
    if (!by) return;
    e.preventDefault?.();
    onChange(fitBox(area, { ...box, x: box.x + by[0]! * 0.01, y: box.y + by[1]! * 0.01 }));
  };
  const grab = { touchAction: "none", userSelect: "none" } as object;
  return (
    <View {...move} {...({ onKeyDown: key, tabIndex: 0 } as object)} role="slider" aria-label="封面的位置，可以拖，也可以按方向鍵" style={[{ position: "absolute", left: box.x * size.width, top: box.y * size.height, width: box.w * size.width, height: boxTall(area, box.w) * size.height, borderWidth: 2, borderColor: c.onInk, boxShadow: "0px 0px 0px 4000px rgba(0,0,0,0.55)" }, grab, { cursor: "move" } as object]}>
      {corners.map(({ right, low, on }) => (
        <View key={`${right}${low}`} {...on} style={[{ position: "absolute", width: 48, height: 48, ...(right ? { right: -14 } : { left: -14 }), ...(low ? { bottom: -14 } : { top: -14 }) }, grab, { cursor: right === low ? "nwse-resize" : "nesw-resize" } as object]}>
          <View style={{ position: "absolute", width: 20, height: 20, borderColor: c.gold, ...(right ? { right: 12, borderRightWidth: 5 } : { left: 12, borderLeftWidth: 5 }), ...(low ? { bottom: 12, borderBottomWidth: 5 } : { top: 12, borderTopWidth: 5 }) }} />
        </View>
      ))}
    </View>
  );
}
