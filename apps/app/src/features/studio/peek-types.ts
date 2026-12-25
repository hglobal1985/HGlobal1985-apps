import type { MediaInfo } from "@shared/studio.ts";

export type PeekHandle = { seek: (sec: number) => void; play: () => void; pause: () => void };
export type PeekProps = {
  media: MediaInfo;
  /** 一打開停在第幾秒。 */
  at: number;
  /** 只看某一格（靜音、不放控制列）；不給＝可以自己播來對時間。 */
  still?: boolean;
  onTime?: (sec: number) => void;
  /** 影片真正多長（貼網址時不知道的，播了才知道）。 */
  onLong?: (sec: number) => void;
};
