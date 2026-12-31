/** 圖片網址：跟伺服器要「剛好夠大」的那一張（純計算，測試看 tests/media-url.test.ts）。 */

/** 伺服器做得出來的寬度（和 apps/learn/src/domains/media/thumbs.ts 同一組：種類越少，越常拿到已經做好的）。160 是頭像專用（正方形、對準臉）。 */
export const WIDTHS = [160, 320, 960, 1280, 1600] as const;
/** 縮圖改版時加一，避開手機裡舊的快取。 */
const VERSION = 3;
/** 只有放在我們自己主機的圖可以縮（設了只給誰看的照片走另一個網址，也可以縮）；YouTube、外面的圖原樣。 */
export const canResize = (url: string): boolean => (url.includes("/media/pub") || /\/photos\/[\w-]+\/pic\?/.test(url)) && !/[?&]w=/.test(url);
export const sized = (url: string, w: number): string => (canResize(url) ? `${url}${url.includes("?") ? "&" : "?"}w=${w}&r=${VERSION}` : url);

/** 畫面上寬 css 點的圖，該拿多寬的。差兩成看不出來，就不多抓一級（大手機兩欄的封面還是拿 320 那一張）。 */
export function widthFor(css: number, dpr: number, avatar = false): number {
  const need = css * Math.min(dpr, 2) * 0.8;
  return WIDTHS.find((w) => w >= need && (avatar || w !== 160)) ?? 1600;
}
/** YouTube 的封面有好幾種大小：小卡片用小的。 */
export function ytThumb(url: string, css: number): string {
  const m = /^https:\/\/(?:i\.ytimg|img\.youtube)\.com\/vi\/([\w-]+)\/(?:hq|sd|mq|maxres)?default\.jpg/.exec(url);
  return m ? `https://i.ytimg.com/vi/${m[1]}/${css <= 200 ? "mqdefault" : "hqdefault"}.jpg` : url;
}
