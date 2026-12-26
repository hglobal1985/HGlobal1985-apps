/**
 * 電腦的浮動小視窗：影片浮在最上面，邊看邊做別的事。要自己按才開。
 * 主畫面的 App 不開：從浮動視窗回來會整片白（2026-12-21 實機遇過）；手機縮小時本來就會繼續放聲音，也不需要。
 */
import { flashText } from "@kit/ui";

const film = () => document.querySelector<HTMLVideoElement>("[data-player] video");
export const canFloat = (): boolean => document.pictureInPictureEnabled === true && matchMedia("(pointer: fine)").matches && !matchMedia("(display-mode: standalone)").matches;
export function float(): void {
  if (document.pictureInPictureElement) return void document.exitPictureInPicture().catch(() => undefined);
  film()?.requestPictureInPicture().catch(() => flashText("這支影片現在不能開浮動視窗", "bad"));
}
