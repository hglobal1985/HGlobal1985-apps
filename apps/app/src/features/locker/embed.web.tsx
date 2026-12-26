/** Facebook、Instagram 官方的播放器：放在檔案頁上面那一格裡看，不用離開 App。 */
import { createElement } from "react";

export const canEmbed = true;
export function Embed({ url, title }: { url: string; title: string }) {
  return createElement("iframe", { src: url, title, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write", allowFullScreen: true, style: { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, background: "black" } });
}
