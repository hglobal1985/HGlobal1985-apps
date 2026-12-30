/** 沒有照片的人：沒有五官、不分男女的人物剪影（寰宇明星，杜杜龍 2026-12-30）。放滿 w×h 的框，圓的、方的都可以。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";

export function Silhouette({ w, h = w }: { w: number; h?: number }) {
  const { c } = useTheme();
  const s = Math.min(w, h);
  const [head, body] = [s * 0.38, s * 0.8];
  const top = h / 2 - s * 0.32;
  const ink = { position: "absolute", backgroundColor: c.accentText, opacity: 0.42 } as const;
  return (
    <View aria-hidden style={{ width: w, height: h, overflow: "hidden", backgroundColor: c.accentSoft }}>
      <View style={{ ...ink, width: head, height: head, borderRadius: head, left: (w - head) / 2, top }} />
      {/* 肩膀：很長的膠囊，下半截切掉；方的框也一路畫到最下面。 */}
      <View style={{ ...ink, width: body, height: h, borderTopLeftRadius: body / 2, borderTopRightRadius: body / 2, left: (w - body) / 2, top: top + head + s * 0.05 }} />
    </View>
  );
}
