/** 相簿短片：在自己的手機上壓小再傳（不用付費的影片服務）。手機 App 版之後再接；網頁版是 clip.web.ts。 */
export type ClipMax = { /** 最長幾秒。 */ sec: number; /** 最大幾 MB。 */ mb: number };
export type Clip = { /** 壓好的短片。 */ file: Blob; /** 封面。 */ still: Blob; seconds: number; /** 原本太長，只取了前面那一段。 */ short: boolean };
export const clipOf = async (_file: Blob, _max: ClipMax, _tick: (part: number) => void): Promise<Clip> => {
  throw new Error("這個版本還不能放短片，請用瀏覽器打開網站上傳");
};
