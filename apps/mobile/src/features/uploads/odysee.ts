import { useEffect, useState } from "react";
import { api } from "@/api/client";

/**
 * Odysee 影片來源（杜杜龍 2026-12-15：新增教材的來源多一個 Odysee 匯入，和 YouTube 一樣可以裁切）。
 * 管理者貼 Odysee 網址 → 伺服器（GET /admin/odysee/resolve）查出固定播放網址（player.odycdn.com/…mp4）、標題、長度。
 * 存檔時 media_ref 存的就是這個播放網址；App 直接用 <video> 播放（不經過 Mux）。
 */
export type OdyseeInfo = { streamUrl: string; title: string; durationSec: number | null; thumbnail: string | null; /** 預覽用的簽章網址（約 10 分鐘有效；沒簽章的網址讀不到影片中段）。 */ playUrl?: string };

/** 已經是固定播放網址（存檔後的 media_ref）。 */
export const isOdyseeStream = (s: string): boolean => /^https:\/\/player\.odycdn\.com\/v6\/streams\/[0-9a-f]{40}\/[0-9a-f]{6,96}\.mp4$/.test(s.trim());

const cache = new Map<string, OdyseeInfo & { at: number }>();
const FRESH = 4 * 60_000; // 簽章約 10 分鐘過期：記 4 分鐘就重新查

/** 查 Odysee 影片（同一個網址查過就用記住的）。找不到丟出錯誤（訊息是白話文）。 */
export async function resolveOdysee(url: string): Promise<OdyseeInfo> {
  const key = url.trim();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit;
  const info = { ...(await api<OdyseeInfo>("GET", `/admin/odysee/resolve?url=${encodeURIComponent(key)}`)), at: Date.now() };
  cache.set(key, info);
  cache.set(info.streamUrl, info);
  return info;
}

/** 依貼的網址查 Odysee 影片（停下來 0.6 秒才查）。url 是 null＝不是 Odysee 網址，不查。 */
export function useOdysee(url: string | null): { info: OdyseeInfo | null; loading: boolean; error: string | null } {
  const [state, setState] = useState<{ info: OdyseeInfo | null; loading: boolean; error: string | null }>({ info: null, loading: false, error: null });
  useEffect(() => {
    const u = url?.trim();
    if (!u) return setState({ info: null, loading: false, error: null });
    const known = cache.get(u);
    if (known && Date.now() - known.at < FRESH) return setState({ info: known, loading: false, error: null });
    let alive = true;
    setState({ info: null, loading: true, error: null });
    const t = setTimeout(() => {
      resolveOdysee(u)
        .then((info) => alive && setState({ info, loading: false, error: null }))
        .catch((e: unknown) => alive && setState({ info: null, loading: false, error: (e as Error).message }));
    }, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [url]);
  return state;
}
