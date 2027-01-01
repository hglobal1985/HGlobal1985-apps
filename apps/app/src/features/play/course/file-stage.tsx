/**
 * 選了一個附件，課程頁最上面那一格就換成它（杜杜龍 2027-01-01，照 LINE 雲頻道）：大大的縮圖，正中間是大按鈕。
 * 影片、聲音是「播放」加「下載」或「開啟影片連結」；簡報、PDF、圖片是「打開來看」加「下載」；連結是「開啟連結」。
 * 沒有資格的按鈕照樣在，灰色，按了說原因。正在播的影片會先縮成小視窗，不會中斷。
 */
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LessonFile } from "@shared/content.ts";
import { fileKind } from "@shared/links.ts";
import { VIDEO_KINDS } from "@shared/locker.ts";
import { sizeText } from "@shared/text.ts";
import { clock } from "@shared/time.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { kindOf } from "@shared/watch/steps.ts";
import { pressBack } from "@kit/layers";
import { through, useLayout, useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { IconButton, type IconName, Img, Press, Text } from "@kit/ui";
import { BigKey, BigKeys, BlankPic, Dark } from "@/features/files/big-keys.tsx";
import { fileIcon } from "@/features/files/icons.ts";
import { Blur } from "../player/controls.tsx";
import { stageHeight } from "../player/place.ts";
import { EditCourse } from "./edit-key.tsx";
import { isMedia, openFile, openOwn, saveFile, saveOwn } from "./open.ts";

/** 選了哪一個附件；f 空白＝放在附件的那支影片自己。 */
export type Filed = { l: PageLesson; f: LessonFile | null };
type Key = { icon: IconName; label: string; off?: boolean; onPress: () => void };

/** 正中間那一顆、旁邊那一顆。 */
function keysOf(page: CoursePage, { l, f }: Filed, onPlay: () => void): [main: Key, more: Key | null] {
  if (!f) {
    const own = l.own;
    const more = own && (own.kind === "open" ? { icon: "open-outline" as const, label: "開啟影片連結", off: !!own.gate, onPress: () => void openOwn(l) } : { icon: "download-outline" as const, label: "下載", off: !!own.gate, onPress: () => void saveOwn(page, l) });
    return [{ icon: "play", label: kindOf(l) === "sound" ? "播放聲音" : "播放影片", onPress: onPlay }, more ?? null];
  }
  const open = () => void openFile(page, l, f);
  if (f.kind === "link") return [{ icon: "open-outline", label: VIDEO_KINDS.includes(f.type) ? "開啟影片連結" : "開啟連結", off: !!f.look, onPress: open }, null];
  const main: Key = isMedia(f) ? { icon: "play", label: f.type === "audio" ? "播放聲音" : "播放影片", onPress: () => (open(), onPlay()) } : f.type === "image" ? { icon: "expand-outline", label: "放大看", onPress: open } : { icon: "document-text-outline", label: "打開來看", onPress: open };
  return [{ ...main, off: !!f.look }, { icon: "download-outline", label: "下載", off: !!f.save, onPress: () => void saveFile(page, l, f) }];
}
/** onPlay＝開始播了：這一格還給播放器。 */
export function FileStage({ page, at, up, edit, onPlay }: { page: CoursePage; at: Filed; up: string; edit: string | null; onPlay: () => void }) {
  const { c } = useTheme();
  const safe = useSafeAreaInsets();
  const { width } = useLayout();
  const { height: see } = useVisible();
  const { l, f } = at;
  const [main, more] = keysOf(page, at, onPlay);
  const type = f ? f.type : kindOf(l) === "sound" ? "audio" : "video";
  const pic = f ? f.pic : l.pic?.src;
  const name = f ? f.name || fileKind(f.type).label : l.title;
  const side = f ? sizeText(f.size) : l.seconds ? clock(l.seconds) : "";
  return (
    <View style={{ backgroundColor: "black", paddingTop: safe.top }}>
      <View style={{ height: stageHeight(width, see, null), overflow: "hidden", backgroundColor: "black" }}>
        <Blur src={pic ?? null} />
        {pic ? <Img src={pic} fill fit="contain" w={Math.min(1280, Math.round(width))} eager clear alt={name} fallback="none" /> : <BlankPic icon={fileIcon(type)[0]} label={fileKind(type).label} />}
        {/* 按圖的任何地方都一樣是正中間那一顆。 */}
        <Press squeeze="none" label={main.label} onPress={main.onPress} style={{ position: "absolute", inset: 0 }} aria-hidden tabIndex={-1} />
        <BigKeys>
          <BigKey {...main} main />
          {more ? <BigKey {...more} /> : null}
        </BigKeys>
        <View style={[{ position: "absolute", top: 2, left: 4, right: 4, flexDirection: "row", justifyContent: "space-between" }, through]}>
          <Dark>
            <IconButton icon="chevron-back" label="返回" color={c.textOnAccent} onPress={() => pressBack(up)} />
          </Dark>
          {edit ? <EditCourse href={edit} /> : null}
        </View>
        <View style={[{ position: "absolute", left: 10, right: 10, bottom: 8, flexDirection: "row", justifyContent: "center" }, through]}>
          <Dark style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, minHeight: 28, maxWidth: "100%" }}>
            <Text fixed bold lines={1} style={{ color: "white", fontSize: 14, lineHeight: 20, flexShrink: 1 }}>
              {name}
            </Text>
            {side ? <Text fixed style={{ color: "white", fontSize: 13, lineHeight: 20 }}>{side}</Text> : null}
          </Dark>
        </View>
      </View>
    </View>
  );
}
