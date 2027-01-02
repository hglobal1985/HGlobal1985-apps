/** 風景款的 LINE 引導頁（佈景第⑯樣）共用的部分：按鈕的顏色、飄的東西。花園的架構在 apps/app/stage/guide/gardens.ts 的 make，每一款自己畫門兩邊的主角。 */
export const guideCss = (main: string, glow: string): string => `
.og-go,.og-dk .og-go{background:${main};color:#fff;box-shadow:0 6px 16px ${main}66}.og-go:before{border-color:${main}}.og-dk .og-go:before{border-color:${glow}}
.og-hd path+path{stroke:${main}}.og-help button{background:${main}}`;
/** 小圖拿掉外框，放進花園裡：原點在下面中間。 */
export const planted = (svg: string, size: number, lift = 0): string => {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const [w, h] = [Number(box?.[1] ?? 24), Number(box?.[2] ?? 24)];
  return `<g transform="translate(${-size / 2} ${-lift - (size * h) / w}) scale(${Math.round((size / w) * 1000) / 1000})">${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
};
