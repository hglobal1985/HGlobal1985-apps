/**
 * 靜音鈕：每一條上方工具列的最右邊都是這一顆（TopBar 已經放好，不用自己放；自己畫工具列的才要放）。
 * 按一下背景音樂和按鈕的聲音都安靜，再按一下恢復成原本的樣子；影片、課程、短影音自己的聲音不受影響。
 * 後台沒開音樂、這台裝置不能播音樂時也在：它還管按鈕的聲音。規則在 store/prefs-core.ts。
 */
import { View } from "react-native";
import { canMusic } from "../feel/can-music";
import { feel } from "../feel/feel.ts";
import { useFront } from "../session/session.ts";
import { flipMute, isMuted } from "../store/prefs-core.ts";
import { getPrefs, setPrefs, usePrefs } from "../store/prefs.ts";
import { useTheme } from "../theme/theme.tsx";
import { IconButton } from "./icon-button.tsx";

/** 現在真的有背景音樂可以放嗎。 */
export const useMusicOn = (): boolean => {
  const set = useFront("music");
  return !!set?.on && set.list.some((x) => x.on) && canMusic();
};
export function SoundKey({ color, lit }: { color?: string; /** 靜音時塗黃：畫面中間有大提示叫他按這一顆。 */ lit?: boolean }) {
  const { c } = useTheme();
  const hasMusic = useMusicOn();
  const off = isMuted(usePrefs(), hasMusic);
  const flip = () => {
    const next = flipMute(getPrefs(), hasMusic);
    setPrefs(next);
    // 打開的那一下就聽得到：按下去的時候還是靜音，要自己補這一聲。
    if (next.sound) feel("tap");
  };
  // 自動檢查用這兩句找「最右邊是不是靜音鈕」（tools/look/check.mjs），改字要一起改。
  const key = <IconButton icon={off ? "volume-mute-outline" : "volume-medium-outline"} label={off ? "現在是靜音，按一下打開聲音" : "現在有聲音，按一下靜音"} color={lit && off ? c.goldText : color} onPress={flip} />;
  return lit && off ? <View style={{ borderRadius: 999, backgroundColor: c.gold }}>{key}</View> : key;
}
