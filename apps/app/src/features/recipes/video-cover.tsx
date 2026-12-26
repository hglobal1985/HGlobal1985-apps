/** 影片還沒按播放的樣子：縮圖＋大播放鈕。 */
import { View } from "react-native";
import { Img, Press } from "@kit/ui";
import { Mask } from "../play/player/mask.tsx";

export const ytPic = (id: string): string => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
export function VideoCover({ type, id, title, onPress }: { type: "youtube" | "gj"; id: string; title: string; onPress: () => void }) {
  return (
    <Press squeeze="row" label={`播放影片：${title}`} onPress={onPress} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, overflow: "hidden", backgroundColor: "black" }}>
      {type === "youtube" ? <Img src={ytPic(id)} w={480} fill /> : null}
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
        <Mask busy={false} icon="play" />
      </View>
    </Press>
  );
}
