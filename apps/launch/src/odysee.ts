// Odysee 影片來源（杜杜龍 2026-12-15：新增教材的來源多一個 Odysee 匯入，和 YouTube 一樣可以裁切）。
// 做法：管理者貼 Odysee 網址 → 伺服器向 Odysee 查出這支影片的「固定播放網址」（player.odycdn.com/v6/streams/<影片編號>/<檔案編號>.mp4，
// 不會過期、支援分段讀取、允許跨網域），存進 lessons.media_ref；播放時 App 直接用 <video> 播這個網址（不經過 Mux，不另外付費）。
// 播放網址只存這一種格式（isOdyseeStream 檢查），不接受其他網域，避免被塞入任意網址。

const API = "https://api.na-backend.odysee.com/api/v1/proxy";
const STREAM_RE = /^https:\/\/player\.odycdn\.com\/v6\/streams\/[0-9a-f]{40}\/[0-9a-f]{6,96}\.mp4$/;

export const isOdyseeStream = (s: string): boolean => STREAM_RE.test(s);

export type OdyseeInfo = { streamUrl: string; title: string; durationSec: number | null; thumbnail: string | null; claimId: string };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
let odyFetch: Fetch = (input, init) => fetch(input, init);
/** 測試用：替換對 Odysee 的請求。 */
export function setOdyseeFetch(f: Fetch): void {
  odyFetch = f;
}

async function rpc<T>(method: string, params: Record<string, unknown>): Promise<T | null> {
  try {
    const res = await odyFetch(`${API}?m=${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method, params }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: T };
    return j.result ?? null;
  } catch {
    return null;
  }
}

/**
 * 把管理者貼的各種 Odysee 網址轉成 lbry:// 網址：
 * - https://odysee.com/@頻道:8/影片名稱:0、https://odysee.com/影片名稱:abc
 * - https://odysee.com/$/download/影片名稱/<40 碼編號>、$/embed/影片名稱/<編號>
 * - lbry://…；也可以直接貼 40 碼影片編號（或播放網址）。
 */
export function lbryUrlOf(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const stream = /player\.odycdn\.com\/v6\/streams\/([0-9a-f]{40})\//.exec(s);
  if (stream) return `lbry://x#${stream[1]}`;
  if (/^[0-9a-f]{40}$/.test(s)) return `lbry://x#${s}`;
  if (s.startsWith("lbry://")) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/(^|\.)odysee\.com$/.test(u.hostname)) return null;
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  if (parts[0] === "$") {
    // $/download/名稱/編號、$/embed/名稱/編號
    const id = parts.find((p) => /^[0-9a-f]{40}$/.test(p));
    const name = parts[2] && parts[2] !== id ? parts[2] : "x";
    return id ? `lbry://${name}#${id}` : null;
  }
  if (!parts.length) return null;
  // @頻道:8/名稱:0 → lbry://@頻道#8/名稱#0
  return `lbry://${parts.map((p) => p.replace(/:/, "#")).join("/")}`;
}

/** 查這支 Odysee 影片：固定播放網址、標題、長度、縮圖。查不到回 null。 */
export async function resolveOdysee(input: string): Promise<OdyseeInfo | null> {
  const lbry = lbryUrlOf(input);
  if (!lbry) return null;
  type Claim = { claim_id?: string; name?: string; value?: { title?: string; video?: { duration?: number }; audio?: { duration?: number }; thumbnail?: { url?: string }; source?: { media_type?: string } }; error?: unknown };
  const r = await rpc<Record<string, Claim>>("resolve", { urls: [lbry] });
  const claim = r ? Object.values(r)[0] : null;
  if (!claim?.claim_id || claim.error) return null;
  const mt = claim.value?.source?.media_type ?? "";
  if (mt && !/^(video|audio)\//.test(mt)) return null;
  const got = await rpc<{ streaming_url?: string }>("get", { uri: `lbry://${claim.name ?? "x"}#${claim.claim_id}`, save_file: false });
  const streamUrl = (got?.streaming_url ?? "").split("?")[0];
  if (!isOdyseeStream(streamUrl)) return null;
  const dur = claim.value?.video?.duration ?? claim.value?.audio?.duration;
  return {
    streamUrl,
    claimId: claim.claim_id,
    title: (claim.value?.title ?? "").trim().slice(0, 200),
    durationSec: typeof dur === "number" && dur > 0 ? dur : null,
    thumbnail: typeof claim.value?.thumbnail?.url === "string" && /^https:\/\//.test(claim.value.thumbnail.url) ? claim.value.thumbnail.url : null,
  };
}

/**
 * 有簽章的播放網址：Odysee 的 mp4 網址沒有簽章時，只有影片最前面一小段（約 50MB）和 CDN 已經快取的部分讀得到，其他回 401「cannot be accessed」（防盜連）；
 * 要整支看完（或跳到中段）必須用 odysee.com/$/download/… 轉址給的簽章網址（約 10 分鐘過期）。
 * 每次播放都向伺服器要一個新的；App 播到一半簽章過期（讀取失敗）會自動再要一次、從原來的秒數接著播（engine.web.ts 的 renewSigned）。
 * 同一支影片 4 分鐘內重複要，直接給同一個（Odysee 同一個 IP 短時間要太多次會回 429）。
 */
const signedSeen = new Map<string, { url: string; at: number }>();
export async function odyseeSigned(ref: string): Promise<string | null> {
  const m = /^https:\/\/player\.odycdn\.com\/v6\/streams\/([0-9a-f]{40})\/([0-9a-f]+)\.mp4$/.exec(ref);
  if (!m) return null;
  const hit = signedSeen.get(ref);
  if (hit && Date.now() - hit.at < 240_000) return hit.url;
  try {
    const res = await odyFetch(`https://odysee.com/$/download/x/${m[1]}`, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const loc = res.headers.get("location") ?? "";
    if (!loc.startsWith(`${ref}?`)) return null;
    const url = loc.replace("download=true&", ""); // 播放用，不要「下載」標記
    signedSeen.set(ref, { url, at: Date.now() });
    return url;
  } catch {
    return null;
  }
}

/**
 * 播放用網址：Odysee 會在背景把原始檔轉成通用格式的 HLS 串流（…/<檔案編號>/master.m3u8，轉好之前回 404「transcoding is in progress」）。
 * 原始檔可能是 AV1 等較新的格式（例如 2026 台中場是 AV1 1440p），舊 iPhone 播不了，所以轉好就優先用 HLS，還沒轉好才用原始 mp4（有簽章的網址）。
 * 查過的結果記在記憶體：轉好了記 6 小時、還沒轉好記 10 分鐘。
 */
const hlsSeen = new Map<string, { ok: boolean; at: number }>();
export async function odyseePlayback(ref: string): Promise<{ kind: "hls" | "video"; url: string }> {
  const hls = ref.replace(/\.mp4$/, "/master.m3u8");
  const seen = hlsSeen.get(ref);
  let ok = !!seen && seen.ok;
  if (!seen || Date.now() - seen.at >= (seen.ok ? 6 * 3600_000 : 600_000)) {
    try {
      const res = await odyFetch(hls, { signal: AbortSignal.timeout(3000) });
      ok = res.ok && (await res.text()).startsWith("#EXTM3U");
    } catch {
      ok = false;
    }
    hlsSeen.set(ref, { ok, at: Date.now() });
  }
  return ok ? { kind: "hls", url: hls } : { kind: "video", url: (await odyseeSigned(ref)) ?? ref };
}
