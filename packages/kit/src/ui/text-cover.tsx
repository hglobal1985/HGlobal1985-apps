/** 沒有封面時的封面：佈景的風景＋名稱大大的寫在正中間；放得多大就多大。風景、字的規則在 theme/cover-art.ts。 */
import { useState } from "react";
import { View } from "react-native";
import { CAMPUS_ART, COVER_SHADOW, coverText } from "../theme/cover-art.ts";
import { AsMember, useTheme } from "../theme/theme.tsx";
import { fitBlock, keepsWords } from "./fit-line.ts";
import { Text } from "./text.tsx";
import { Trim } from "./trim.tsx";
import { BY_WORD, byWord } from "./words.ts";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
const WORDS = { textShadow: COVER_SHADOW, textWrap: "balance" } as object;
type Props = {
  title: string;
  w: number;
  h: number;
  /** 上面、下面、左右讓出多少給日期標和按鈕。 */
  top?: number;
  bottom?: number;
  side?: number;
};
/** 在管理畫面裡也照會員看到的那一款畫（風景和底色都是）。 */
export const TextCover = (p: Props) => (
  <AsMember>
    <Art {...p} />
  </AsMember>
);
function Art({ title, w, h, top = 0, bottom = 0, side = 0 }: Props) {
  const { c, look } = useTheme();
  const [box, setBox] = useState({ w, h });
  const pad = Math.max(6, box.w * 0.06);
  const room = box.h - top - bottom;
  const [max, min] = coverText(box.w);
  const wide = box.w - (pad + side) * 2;
  const size = fitBlock(title, wide, room - pad, max, min);
  const whole = keepsWords(title, wide, size);
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={[FILL, { overflow: "hidden", backgroundColor: c.navBar }]}>
      {look.trim?.cover ? (
        <Trim>
          <look.trim.cover />
        </Trim>
      ) : (
        <View aria-hidden style={[FILL, CAMPUS_ART as object]} />
      )}
      {title ? (
        <View style={{ position: "absolute", top, bottom, left: pad + side, right: pad + side, alignItems: "center", justifyContent: "center" }}>
          {/* 名稱長到最小的字也放不下（例如整篇貼文當標題）：放得下幾行就幾行，不可以被外框切掉半個字。 */}
          <Text fixed bold center lines={Math.max(1, Math.floor((room - 4) / (size * 1.25)))} style={{ ...WORDS, ...(whole ? BY_WORD : null), color: c.textOnAccent, fontSize: size, lineHeight: size * 1.25 }}>
            {whole ? byWord(title) : title}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
