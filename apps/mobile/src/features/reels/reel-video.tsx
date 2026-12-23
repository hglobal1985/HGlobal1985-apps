/**
 * 首頁短影音的播放器（App 版）：手機 App 版目前只顯示封面（和Line雲端頻道一樣），網頁版才自動播放（reel-video.web.tsx）。
 * 按「看完整版」到課程頁用正式播放器看。
 */
export function ReelVideo(_: {
  kind: "youtube" | "mux";
  videoId?: string | null;
  src?: string | null;
  start: number;
  end: number;
  clipped?: boolean;
  muted: boolean;
  active: boolean;
  onProgress?: (sec: number, len: number, abs: number) => void;
  onPlaying?: () => void;
  onSoundBlocked?: () => void;
  onAspect?: (ratio: number) => void;
  cropPad?: number;
  seek?: { t: number; n: number } | null;
  onEnded?: () => void;
  paused?: boolean;
  onStuck?: (stuck: boolean) => void;
  onSlow?: (slow: boolean) => void;
  onRebuild?: () => void;
}) {
  return null;
}

export function warmMux(): void {}
