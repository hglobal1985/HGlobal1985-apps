import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";

/** 特大播放／暫停鈕的標準大小（放得下就用這個；播放區太矮時由呼叫端縮小）。 */
export const CENTER_PLAY_SIZE = 104;
/** 播放中，點畫面叫出來後多久自動淡出（毫秒）。 */
export const CENTER_PLAY_HIDE_MS = 2500;

/**
 * 影片正中間的特大「播放／暫停」鈕（共用元件；杜杜龍 2026-12-17）。
 * 取代舊的「點畫面左右快轉／倒退、長按 2 倍速、畫面分左中右三個區域」：現在點畫面任何地方只會叫出這顆按鈕（與控制列），
 * 按它＝播放或暫停；播放中過 2～3 秒自動淡出，暫停時一直顯示。
 * 外觀：圓形黑色半透明底、白色線條圖示（不用 emoji、不用實心圖）；只負責畫面，不管播放引擎。
 * 以後要改這顆按鈕的長相，只改這個檔案，全站播放器（課程影片、YouTube、Line儲存櫃、附件影片、影片檢視）一起變。
 */
export function CenterPlayButton({ playing, visible, size = CENTER_PLAY_SIZE, onPress }: { playing: boolean; /** false＝淡出、不能按。 */ visible: boolean; size?: number; onPress: () => void }) {
  const icon = Math.round(size * 0.5);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? "暫停" : "播放"}
      onPress={onPress}
      disabled={!visible}
      style={[styles.btn, { width: size, height: size, borderRadius: size / 2, opacity: visible ? 1 : 0 }, { pointerEvents: visible ? "auto" : "none", transitionProperty: "opacity", transitionDuration: "250ms" } as object]}
    >
      <Svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" pointerEvents="none">
        <Path d={playing ? "M8.5 5v14M15.5 5v14" : "M8 5.2v13.6L19 12z"} stroke="#fff" strokeWidth={playing ? 2.6 : 2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

/**
 * 簡單播放器（附件影片、影片檢視）用的顯示規則：點畫面＝叫出／收起特大鈕；播放中 2.5 秒自動收起；暫停時一直顯示。
 * 回傳 visible（現在要不要顯示）與 onTap（畫面被點一下時呼叫）。
 */
export function useCenterPlayButton(playing: boolean): { visible: boolean; onTap: () => void } {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(false), CENTER_PLAY_HIDE_MS);
  }, []);
  // 播放／暫停一改變就重新計時（按了大按鈕開始播放後，再過 2.5 秒才淡出）。
  useEffect(() => {
    if (shown) arm();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const onTap = useCallback(() => {
    setShown((v) => {
      if (v && playing) return false;
      arm();
      return true;
    });
  }, [playing, arm]);
  return { visible: shown || !playing, onTap };
}

const styles = StyleSheet.create({
  btn: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", borderWidth: 2, borderColor: "rgba(255,255,255,0.9)" },
});
