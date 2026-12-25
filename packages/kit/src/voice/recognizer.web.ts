/**
 * 這個瀏覽器的語音辨識；沒有就是 null。
 * iPhone、iPad 從主畫面打開的網站也當成沒有：那裡一啟動就沒反應，會整個卡住（杜杜龍 2026-12-12 回報）；鍵盤上的麥克風很好用。
 */
import type { Recognizer } from "./listen.ts";

type Win = { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
export function recognizer(): (new () => Recognizer) | null {
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const alone = (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
  if (apple && alone) return null;
  const w = window as unknown as Win;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
