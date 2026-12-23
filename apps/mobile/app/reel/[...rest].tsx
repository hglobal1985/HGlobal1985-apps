import { Redirect, useLocalSearchParams } from "expo-router";

/**
 * 短影音分享網址（杜杜龍 2026-12-22）：/reel/課程網址/教材永久編號?at=秒-密碼 → 首頁短影音，第一支就是分享的那一段。
 * 例：/reel/122/5/3?at=130-k7f、/reel/Award/2026/3?at=130-k7f；這門課還沒配號時是 /reel/122/5?lesson=教材&at=秒-密碼。密碼（杜杜龍 2026-12-23）由伺服器檢查，沒有密碼的舊網址播當天那一段。
 * /reel/代碼（早上預覽版的舊格式）照樣打得開。秒數參數不可以叫 t（首頁的 ?t= 是「加入主畫面」登入通行證）。
 */
export default function ReelShareRoute() {
  const p = useLocalSearchParams<{ rest: string[]; at?: string; lesson?: string }>();
  const segs = (Array.isArray(p.rest) ? p.rest : [p.rest]).filter(Boolean).map(String);
  const at = p.at ? String(p.at) : undefined;
  if (segs.length === 1) return <Redirect href={{ pathname: "/", params: { c: segs[0]! } }} />;
  return <Redirect href={{ pathname: "/", params: { rp: segs.join("/"), ...(at ? { at } : {}), ...(p.lesson ? { lesson: String(p.lesson) } : {}) } }} />;
}
