import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import type { Playback } from "@/api/client";
import { InlineAudio } from "./audio-bar";
import { LessonPlayer } from "./lesson-player";
import { PlayerControls } from "./player-controls";
import { PlayerSlot } from "./player-slot";

/**
 * 課程頁「播放區」模版（杜杜龍 2026-11-24：至尊模式與超派模式的播放器必須同一份，改一邊兩邊一起變）。
 * 超派模式（app/course/[id].tsx）與至尊模式（app/course/[id].tsx 的 elder 分支）都只用這個元件：
 * 影片＝播放舞台（PlayerSlot）＋控制列（PlayerControls）；純音檔＝InlineAudio；舊版 YouTube＝LessonPlayer；
 * 還沒開始播放＝只有 idle（封面），不顯示時間軸（杜杜龍 2026-12-16 永久：進入課程頁時封面一律不放時間軸；時間軸只有播放中那一款半透明的）。
 * 轉橫放自動全螢幕、縮小成小視窗、全螢幕控制列等行為都在全站播放器（player-layer.web.tsx／engine）：兩個模式本來就共用，
 * 只要這裡的畫面骨架一致，兩邊就完全相同；以後要改播放區的長相或位置，只改這個檔案。
 */
export function LessonStage({
  stage,
  legacy,
  onLegacyEnd,
  idle,
}: {
  /** 目前釘住的播放軌（沒有＝還沒播放）。 */
  stage: { key: string; audio: boolean } | null;
  /** 舊版 YouTube 播放來源。 */
  legacy?: Playback | null;
  onLegacyEnd?: () => void;
  /** 還沒播放時顯示的封面（EDM）。 */
  idle?: ReactNode;
}) {
  if (stage) {
    return (
      <View>
        {stage.audio ? (
          <>
            {/* 純音檔：最大化的頁面上方一樣放封面（優先：這堂的人物封面 > 課程封面圖 > 文字封面圖） */}
            {idle}
            <InlineAudio trackKey={stage.key} />
          </>
        ) : (
          <>
            <PlayerSlot trackKey={stage.key} />
            {/* 網頁版控制列疊在影片下緣（player-layer.web.tsx，杜杜龍 2026-12-16 YouTube 樣式）；App 版仍放在影片下方 */}
            {Platform.OS === "web" ? null : <PlayerControls />}
          </>
        )}
      </View>
    );
  }
  if (legacy) return <LessonPlayer playback={legacy} onSegmentEnd={onLegacyEnd} />;
  return <>{idle}</>;
}
