/** 背景音樂的靜音鈕（放在首頁和「我的」上方）。後台沒開音樂、或這台裝置不能播，就整顆不出現。 */
import { canMusic } from "../feel/can-music";
import { useFront } from "../session/session.ts";
import { setPrefs, usePrefs } from "../store/prefs.ts";
import { IconButton } from "./icon-button.tsx";

export const useMusicOn = (): boolean => {
  const set = useFront("music");
  return !!set?.on && set.list.some((x) => x.on) && canMusic();
};
export function MusicButton({ color }: { color?: string }) {
  const { music } = usePrefs();
  if (!useMusicOn()) return null;
  return <IconButton icon={music ? "volume-medium-outline" : "volume-mute-outline"} label={music ? "關掉背景音樂" : "打開背景音樂"} color={color} onPress={() => setPrefs({ music: !music })} />;
}
