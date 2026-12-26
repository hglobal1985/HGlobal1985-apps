/** 剪好的一小段：影片、封面圖，和量到的長度、大小。mute＝這支本來有聲音，但這個瀏覽器放不進去。 */
export type Piece = { file: Blob; cover: Blob; width: number; height: number; seconds: number; mute: boolean };
/** 打開的一支影片：只讀需要的地方，原本的檔案不會整支讀進來。 */
export type Tape = {
  long: number;
  /** 一格一格的小圖（幾秒的畫面），抓到一張就給一張。 */
  frames: (at: readonly number[], wide: number, each: (i: number, uri: string) => void) => Promise<void>;
  cut: (from: number, to: number, opt?: { onProgress?: (ratio: number) => void; signal?: AbortSignal }) => Promise<Piece>;
  close: () => void;
};
export type OpenTape = (file: Blob) => Promise<Tape>;
