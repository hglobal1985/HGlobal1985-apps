import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";
import { notePipStarted } from "./pip-help-store";
import { VideoView } from "expo-video";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { StageFrame } from "@/ui/stage-frame";
import { engine } from "./engine";
import { usePlayer } from "./use-player";

/**
 * 課程頁的影片區塊（手機 App）：顯示全站同一個播放器的畫面；離開頁面後播放器由浮動小視窗接手。
 * 已移除雙指放大與拖曳（杜杜龍 2026-11-24）。
 */
export function PlayerSlot({ trackKey, fill }: { trackKey: string; /** 填滿外層給的框（Line儲存櫃檔案頁上半部的預覽區）；沒給＝課程頁的舞台尺寸。 */ fill?: boolean }) {
  const s = usePlayer();
  const view = useRef<VideoView>(null);
  useFocusEffect(
    useCallback(() => {
      engine.setSlot(trackKey);
      engine.setFullscreenTarget(view.current);
      return () => (engine.clearSlot(trackKey), engine.setFullscreenTarget(null));
    }, [trackKey]),
  );
  const p = s.track?.key === trackKey ? engine.player() : null;
  // 影片區跟著頁面一起上下捲動，不縮小（杜杜龍 2026-12-06 永久）；離開這一頁才由浮動小視窗（player-layer.tsx）接手。
  const Box = fill ? FillBox : StageFrame;
  return (
    <Box>
      <View style={StyleSheet.absoluteFill}>{p ? <VideoView ref={view} player={p} style={StyleSheet.absoluteFill} nativeControls={false} contentFit={STAGE_VIDEO_FIT} allowsPictureInPicture startsPictureInPictureAutomatically onPictureInPictureStart={notePipStarted} /> : null}</View>
    </Box>
  );
}

const FillBox = ({ children }: { children?: ReactNode }) => <View style={{ flex: 1, alignSelf: "stretch", backgroundColor: "#000" }}>{children}</View>;
