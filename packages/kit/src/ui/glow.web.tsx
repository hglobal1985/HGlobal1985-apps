/**
 * 行動條碼的白底特別亮（杜杜龍 2026-12-28：「顯示 QR code 的頁面，系統要自動將手機螢幕調到最亮」）。
 * 網頁不能動手機的亮度；但是有「高亮度顯示」的手機，遇到這種白色的圖會自己把那一塊點到最亮。其他手機看到的就是普通的白色。
 */
import { useState } from "react";

/** 十六點見方、最亮的白（高亮度格式的圖，314 個位元組）。 */
const WHITE = "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUEAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAZAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAQAAAAEAAAABBwaXhpAAAAAAMKCgoAAAAMYXYxQ4EgQAAAAAATY29scm5jbHgACQAQAAkAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAhbWRhdAoIOAz/28JEAkQyDRKAAABAAAAAAFet+O8=";
export function Glow() {
  const [ok, setOk] = useState(true);
  return ok ? <img aria-hidden alt="" src={WHITE} onError={() => setOk(false)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", borderRadius: 14 }} /> : null;
}
/** 網頁不能動手機的亮度。 */
export const useBright = (): void => undefined;
