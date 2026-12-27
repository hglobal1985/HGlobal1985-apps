import type { MusicItem } from "../../../shared/src/music.ts";

export type MusicPlayer = {
  /** 要播這幾首（隨機，每一首都放過才會重複）；volume 0～100。瀏覽器還不准出聲的話先準備好，第一次碰到螢幕馬上開始。 */
  play(list: readonly MusicItem[], volume: number): void;
  /** 輕輕收掉；下次 play 從同一秒接著。 */
  pause(): void;
  /** 下次 play 換另一首從頭放（離開 App 再回來）。 */
  fresh(): void;
  /** 後台試聽這一首：從頭播一次。ready＝開始有聲音；done＝播完、被停掉（true）或放不出來（false）。回傳「停」。 */
  preview(item: MusicItem, volume: number, on: { ready: () => void; done: (ok: boolean) => void }): () => void;
};
