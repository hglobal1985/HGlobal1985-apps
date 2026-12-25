import type { MusicItem } from "../../../shared/src/music.ts";

export type MusicPlayer = {
  /** 要播這幾首（照順序輪流，從哪一首開始隨機）；volume 0～100。還沒碰過螢幕的話，第一次碰到才開始。 */
  play(list: readonly MusicItem[], volume: number): void;
  /** 輕輕收掉；下次 play 從同一秒接著。 */
  pause(): void;
  /** 後台試聽這一首：從頭播一次。ready＝開始有聲音；done＝播完、被停掉（true）或放不出來（false）。回傳「停」。 */
  preview(item: MusicItem, volume: number, on: { ready: () => void; done: (ok: boolean) => void }): () => void;
};
