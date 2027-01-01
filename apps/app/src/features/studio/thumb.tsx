/** 教材的小圖：影片畫面、自己上傳的封面，或檔案種類的圖示；右下角是長度。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Img, Text } from "@kit/ui";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";
import { useLessonPic } from "./frame-pics.ts";
import { lessonIcon } from "./pics.ts";

export function Thumb({ lesson, media, w = 92, eager }: { lesson: LessonDoc; media: MediaInfo | undefined; w?: number; eager?: boolean }) {
  const { c, sz, tint } = useTheme();
  const { pic } = useLessonPic(lesson, media);
  const [icon, color] = lessonIcon(lesson, media);
  const width = sz(w);
  const tile = (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={Math.round(w * 0.32)} color={tint(color)} />
    </View>
  );
  return (
    <View style={{ width, height: Math.round((width * 9) / 16), flexShrink: 0 }}>
      <Img src={pic} w={w} fill radius={11} fallback={tile} eager={eager}>
        {media?.dead ? <Tag text="影片失效" back={c.dangerFill} /> : lesson.minutes > 0 ? <Tag text={`${lesson.minutes} 分`} /> : null}
      </Img>
    </View>
  );
}
function Tag({ text, back }: { text: string; back?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", right: 4, bottom: 4, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: back ?? "rgba(0,0,0,0.68)" }}>
      <Text variant="tiny" fixed style={{ color: c.textOnAccent, fontSize: 11, lineHeight: 15 }}>
        {text}
      </Text>
    </View>
  );
}
