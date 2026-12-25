/** 舊寫法的補齊：現在還需要的只剩這幾個（iOS 14 以上的 Safari）。原本的套件帶了三家瀏覽器十幾年的份。 */
const WEBKIT = new Set(["appearance", "backdropFilter", "boxDecorationBreak", "clipPath", "hyphens", "maskClip", "maskComposite", "maskImage", "maskOrigin", "maskPosition", "maskRepeat", "maskSize", "textDecorationColor", "textDecorationLine", "textDecorationStyle", "textSizeAdjust", "userSelect"]);
export default function prefix(style) {
  const out = {};
  for (const k in style) {
    if (WEBKIT.has(k)) out[`Webkit${k[0].toUpperCase()}${k.slice(1)}`] = style[k];
    out[k] = style[k];
  }
  return out;
}
