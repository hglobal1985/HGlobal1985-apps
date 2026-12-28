/** 清單的封面：佈景的風景（或自己挑的底色、底圖）＋白色大字；選了「用內容的圖」就只有圖。全站的清單封面都用這一個。 */
import { useState } from "react";
import { View } from "react-native";
import { gradients, useTheme } from "@kit/theme";
import { fromPic, Img, Text, TextCover } from "@kit/ui";
import { fitBlock } from "@kit/ui/fit-line.ts";
import { LIST_COLORS, type ListCover } from "@shared/walk/list.ts";

/** 左上到右下的漸層。 */
export const fill = (color: string): object => {
  const [from, to] = gradients[color] ?? gradients.forest!;
  return { backgroundColor: from, backgroundImage: `linear-gradient(135deg, ${from}, ${to})` };
};
/** 分成兩行時上下差不多長，不要最後一行只剩一個字。 */
const BALANCE = { textWrap: "balance" } as object;
const ALL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
export function ListCoverView({ cover: { text, color, pic }, w, ratio = 16 / 9, radius = 0, eager }: { cover: ListCover; /** 大約多寬。 */ w: number; ratio?: number; radius?: number; eager?: boolean }) {
  const { c } = useTheme();
  // 沒有另外挑底色、底圖的（第一個就是預設）：用佈景的風景（杜杜龍 2026-12-28）。
  const plain = !pic && color === LIST_COLORS[0];
  const [box, setBox] = useState({ w, h: w / ratio });
  // 字最大到封面高度的四成多一點，放不下就縮小、換行。
  const pad = box.w * 0.06;
  const size = fitBlock(text, box.w - pad * 2, box.h - pad, box.h * 0.42, 9);
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={[{ width: "100%", aspectRatio: ratio, borderRadius: radius, overflow: "hidden" }, plain ? null : (fill(color) as object)]}>
      {plain ? <TextCover title="" w={w} h={w / ratio} /> : null}
      {pic ? <Img {...fromPic(pic)} w={w} fill eager={eager} fallback="none" /> : null}
      {text ? (
        <View style={[ALL, { alignItems: "center", justifyContent: "center", padding: pad, backgroundColor: pic ? "rgba(0,0,0,0.42)" : undefined }]}>
          <Text fixed bold center style={{ ...BALANCE, color: c.textOnAccent, fontSize: size, lineHeight: size * 1.25, textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: Math.max(3, size * 0.12) }}>
            {text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
