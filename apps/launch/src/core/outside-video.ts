import type { OutsideVideo } from "../contract/outside-video.ts";

/**
 * 站外影片來源：乾淨世界（ganjingworld.com）與 Odysee（杜杜龍 2026-12-23）。
 * 先只給「影片來源測試」頁用（routes/source-lab.ts），杜杜龍試過決定全面使用後，才接到新增教材、匯入等功能。
 * - 乾淨世界：讀官方嵌入頁（/embed/編號）裡的影片資料，串流允許別的網站播放，聲音另有一條，所以全站播放器可以完整使用。
 * - Odysee：用公開 API 查影片；只有 Odysee 已經轉成通用格式（HLS）的影片，別的網站才播得了。
 *   還沒轉好的原始檔有防盜連（回 401）——**不可以假冒來源或借用下載簽章繞過**，改用官方嵌入播放器。
 * 只連這兩個網站的固定網址，不接受其他網域。
 */
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type OutsideRef = { source: "ganjing"; id: string } | { source: "odysee"; lbry: string };

const GJ_ID = /^1[0-9A-Za-z]{19,39}$/;
const ODY_API = "https://api.na-backend.odysee.com/api/v1/proxy";

/** 看得懂的網址才回傳；其他（別的網站、頻道頁、首頁）回 null。 */
export function outsideRef(input: string): OutsideRef | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  let parts: string[];
  try {
    parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  } catch {
    return null;
  }
  if (/(^|\.)(ganjingworld|ganjing)\.com$/i.test(u.hostname)) {
    // /video/編號、/zh-TW/video/編號、/shorts/編號、/live/編號、/embed/編號（後面可能再接標題）
    const at = parts.findIndex((p) => /^(video|shorts|live|embed)$/.test(p));
    const id = at >= 0 ? parts.slice(at + 1).find((p) => GJ_ID.test(p)) : undefined;
    return id ? { source: "ganjing", id } : null;
  }
  if (/(^|\.)odysee\.com$/i.test(u.hostname)) {
    if (parts[0] === "$") {
      if (parts[1] !== "embed" && parts[1] !== "download") return null;
      parts = parts.slice(2);
      const full = parts.find((p) => /^[0-9a-f]{40}$/.test(p));
      if (full) return { source: "odysee", lbry: `lbry://${parts[0] === full ? "x" : parts[0]}#${full}` };
    }
    // @頻道:8/影片:0 或 影片:abc；只有 @頻道＝頻道頁，不是影片
    if (!parts.length || parts.length > 2 || (parts.length === 1 && parts[0]!.startsWith("@"))) return null;
    return { source: "odysee", lbry: `lbry://${parts.map((p) => p.replace(":", "#")).join("/")}` };
  }
  return null;
}

const num = (s: string | undefined): number | null => (s && Number(s) > 0 ? Number(s) : null);
const httpsOnly = (s: string | undefined | null): string | null => (s && /^https:\/\//.test(s) ? s : null);

/** 乾淨世界嵌入頁 → 影片資料。頁面把資料拆成好幾段字串放在程式碼裡，先接回來再找這支影片的欄位。 */
export function parseGanjing(html: string, id: string): OutsideVideo | null {
  let t = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      t += JSON.parse(m[1]!) as string;
    } catch {
      /* 這一段格式不對就略過 */
    }
  }
  const at = t.indexOf(`"id":"${id}"`);
  if (at < 0) return null;
  const after = t.slice(at, at + 20_000);
  const before = t.slice(Math.max(0, at - 6000), at);
  const text = (k: string) => {
    for (const m of after.matchAll(new RegExp(`"${k}":("(?:[^"\\\\]|\\\\.)+")`, "g"))) return JSON.parse(m[1]!) as string;
    return undefined;
  };
  const size = [...before.matchAll(/"extra":\{([^{}]*)\}/g)].at(-1)?.[1] ?? "";
  const stream = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"]+\.m3u8$/.exec(text("video_url") ?? "")?.[0] ?? null;
  const locked = /"no_access_right":true/.test(after) || !![...before.matchAll(/"encrypt_method":"([^"]*)"/g)].at(-1)?.[1];
  return {
    source: "ganjing",
    id,
    title: (text("title") ?? "").trim().slice(0, 200) || "乾淨世界影片",
    seconds: num(/"duration":([\d.]+)/.exec(after)?.[1]),
    width: num(/"width":(\d+)/.exec(size)?.[1]),
    height: num(/"height":(\d+)/.exec(size)?.[1]),
    poster: httpsOnly(text("poster_url")),
    hls: locked ? null : stream,
    embed: `https://www.ganjingworld.com/embed/${id}`,
    note: locked ? "這支影片在乾淨世界設了觀看限制，只能用官方播放器。" : stream ? null : "乾淨世界還沒有提供這支影片的串流（可能剛上傳還在處理，或正在直播），先用官方播放器。",
  };
}

type Claim = { claim_id?: string; name?: string; canonical_url?: string; error?: unknown; value?: { title?: string; thumbnail?: { url?: string }; video?: { duration?: number; width?: number; height?: number }; source?: { sd_hash?: string; media_type?: string } } };

async function odysee(lbry: string, f: Fetch): Promise<OutsideVideo | null> {
  const res = await f(`${ODY_API}?m=resolve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "resolve", params: { urls: [lbry] } }), signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error("odysee");
  const c = Object.values(((await res.json()) as { result?: Record<string, Claim> }).result ?? {})[0];
  const sd = c?.value?.source?.sd_hash ?? "";
  if (!c?.claim_id || c.error || !/^[0-9a-f]{40}$/.test(c.claim_id) || !/^[0-9a-f]{12,}$/.test(sd)) return null;
  if (!/^video\//.test(c.value?.source?.media_type ?? "")) return null;
  // Odysee 轉好通用格式後固定放在這個網址；還沒轉好回 404，有觀看限制回 401／402／403。
  const hls = `https://player.odycdn.com/v6/streams/${c.claim_id}/${sd.slice(0, 6)}/master.m3u8`;
  const probe = await f(hls, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  const ok = !!probe?.ok && (await probe.text()).startsWith("#EXTM3U");
  const v = c.value?.video;
  return {
    source: "odysee",
    id: c.claim_id,
    title: (c.value?.title ?? "").trim().slice(0, 200) || "Odysee 影片",
    seconds: v?.duration && v.duration > 0 ? v.duration : null,
    width: v?.width || null,
    height: v?.height || null,
    poster: httpsOnly(c.value?.thumbnail?.url),
    hls: ok ? hls : null,
    // 嵌入網址一定要帶完整的「頻道／影片」路徑，只給編號會顯示「Content unavailable」。
    embed: `https://odysee.com/$/embed/${(c.canonical_url ?? `lbry://${c.name ?? "x"}#${c.claim_id}`).replace("lbry://", "").split("/").map((p) => encodeURIComponent(p.replace("#", ":")).replace(/%40/g, "@").replace(/%3A/g, ":")).join("/")}`,
    note: ok ? null : probe && [401, 402, 403].includes(probe.status) ? "Odysee 不開放在別的網站直接播這支影片的串流，只能用官方播放器。" : "Odysee 還沒把這支影片轉成通用格式，行動大學播放器播不了，只能用官方播放器。",
  };
}

/** 查一支站外影片；找不到回 null；對方網站連不上丟出錯誤。 */
export async function readOutsideVideo(ref: OutsideRef, f: Fetch = (i, o) => fetch(i, o)): Promise<OutsideVideo | null> {
  if (ref.source === "odysee") return odysee(ref.lbry, f);
  const res = await f(`https://www.ganjingworld.com/embed/${ref.id}`, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; video-embed)" }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("ganjing");
  return parseGanjing(await res.text(), ref.id);
}
